// _qa/qa_v72_ind_probe.js —— 独立复测探针（不复用 v72_probe.js 任何断言 / 任何计数口径）
// 每个 section 返回 [{ok,name,extra}]；自己还原现场。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(sel,root){return (root||document).querySelector(sel)}
  function cnt(str,re){return (String(str).match(re)||[]).length}
  function J(x){return JSON.stringify(x)}
  function pageOf(id){var r=null;A().PAGES.forEach(function(p){if(p.id===id)r=p});return r}
  function viewOf(pid,vkey){
    var p=pageOf(pid),v=null;
    if(p)p.views.forEach(function(x){if(x.key===vkey)v=x});
    if(p){A().ui.page=pid;A().ui.tab[pid]=vkey}
    return {p:p,v:v,id:pid+'/'+vkey};
  }
  function render(pid,vkey){
    var x=viewOf(pid,vkey);
    if(!x.p||!x.v)return '';
    return A().viewBodyHTML(x.p,x.v);
  }
  function dsViews(){
    var out=[];
    A().PAGES.forEach(function(p){p.views.forEach(function(v){
      if(v.ds)out.push({p:p,v:v,id:p.id+'/'+v.key,ds:v.ds});
    })});
    return out;
  }
  function allViews(){
    var out=[];
    A().PAGES.forEach(function(p){p.views.forEach(function(v){out.push({p:p,v:v,id:p.id+'/'+v.key})})});
    return out;
  }
  // 渲染出的**distinct**记录 id（同一条在多个分组里重复出现只算一次）
  function idsIn(html,ds){
    var out=[],seen={},re=new RegExp('data-open="1" data-ds="'+ds+'" data-id="([^"]+)"','g'),m;
    while((m=re.exec(html))){if(!seen[m[1]]){seen[m[1]]=1;out.push(m[1])}}
    return out;
  }
  function idsOfRows(v){return A().rowsOf(v).map(function(r){return r.id})}
  // ui 纯内存态快照 / 还原
  function snap(){
    var u=A().ui,o={vmode:{},vfilter:{},filter:{},vcfg:{},tab:{},expand:{},page:u.page,search:u.search,setTab:u.setTab};
    ['vmode','vfilter','filter','vcfg','tab','expand'].forEach(function(k){
      Object.keys(u[k]||{}).forEach(function(x){o[k][x]=u[k][x]});
    });
    return o;
  }
  function restore(s){
    var u=A().ui,k;
    u.vmode={};u.vfilter={};u.filter={};u.vcfg={};u.expand={};u.tab={};
    ['vmode','vfilter','filter','vcfg','tab','expand'].forEach(function(key){
      for(k in s[key])if(Object.prototype.hasOwnProperty.call(s[key],k))u[key][k]=s[key][k];
    });
    u.page=s.page||'home';u.search=s.search||'';u.setTab=s.setTab;
    A().refreshAll();
  }
  // 真实 UI 路径：给工具栏 select 设值 + 派发 change（不直接调 setVfilter / setVmode）
  function uiSet(pid,vk,attr,key,val){
    var x=viewOf(pid,vk);
    A().ui.page=pid;A().ui.tab[pid]=vk;A().refreshAll();
    var sel=$('#ntPage .nt-tool select['+attr+'="'+key+'"]');
    if(!sel)return null;
    sel.value=val;
    sel.dispatchEvent(new Event('change',{bubbles:true}));
    return sel;
  }
  // 独立命中数：按文档语义（字符串相等 / tier 走 qualRank(qualValue)）从 liveList 数
  function hitCount(v,key,val){
    var api=A(),n=0;
    api.liveList(v.ds).forEach(function(r){
      if(key==='tier'){if(api.qualRank(api.qualValue(r))===val)n++}
      else if(String(r[key]==null?'':r[key])===val)n++;
    });
    return n;
  }

  // 基线快照（**首次调用时**才取 —— 探针脚本在 boot 之前执行，此时 window.__api 还不存在）
  var _initTypes=null;
  function initTypes(){
    if(_initTypes)return _initTypes;
    _initTypes={};
    A().PAGES.forEach(function(p){p.views.forEach(function(v){_initTypes[p.id+'/'+v.key]=v.type})});
    return _initTypes;
  }

  // ==========================================================================
  // ① 筛选条覆盖：自己数 46 / 41，并逐个核 5 个无条视图的理由
  // ==========================================================================
  function coverage(){
    var api=A(),R=[],sn=snap();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var ds=dsViews(),noDs=allViews().filter(function(x){return !x.v.ds});
    var withBar=[],noBar=[],partial=[];
    ds.forEach(function(x){
      api.ui.page=x.p.id;
      var tb='';
      try{tb=api.toolbarHTML(x.p,x.v)||''}catch(e){partial.push(x.id+' toolbar抛错 '+e.message);return}
      var n=cnt(tb,/data-vfilter="/g);
      var dims=(api.vfilterDimsOf(x.v)||[]).length;
      if(n>0){withBar.push(x.id);if(n!==dims)partial.push({id:x.id,sel:n,dims:dims})}
      else noBar.push(x.id);
    });
    // 【v73·记账】46 → 49（entry / account / ledger 三个新 ds 视图）
    ok('有 ds 的视图共 49 个',ds.length===49,{n:ds.length});
    // 【v73·记账】5 → 6（billing/stats 是只读聚合，刻意不挂 ds）
    ok('无 ds 的视图共 6 个',noDs.length===6,noDs.map(function(x){return x.id}));
    // 【v72 终验·改】content/topics 补了 color 维度 → 有筛选条从 41 升到 42；无条从 5 降到 4
    // 【v73·记账】42 → 44（billing/flow 与 billing/accounts 各出 3 / 1 个下拉）
    ok('真有筛选条（toolbarHTML 里含 data-vfilter）的视图数 = 44',withBar.length===44,
      {bar:withBar.length,noBar:noBar.length,noBarList:noBar});
    ok('有条视图的下拉数 === vfilterDimsOf 数（没有「只出一半」的）',partial.length===0,partial);

    var rows=[];
    noBar.forEach(function(id){
      var x=dsViews().filter(function(y){return y.id===id})[0];
      var dims=api.vfilterDimsOf(x.v)||[];
      var allowed=api.vfilterAllowed(x.v);
      // 候选可筛字段：schema 里所有「单值 select 且有选项」的字段（漏做检测的独立口径）
      var cand=[];
      api.dsFields(x.ds).forEach(function(f){
        if(!f||!f.key)return;
        if(f.type!=='select')return;
        var opts=[];
        try{opts=api.fieldOpts(f)||[]}catch(e){}
        if(opts.length)cand.push(f.key);
      });
      rows.push({id:id,dims:dims.map(function(d){return d.key}),allowed:allowed,date:api.DATE_F[x.ds]||'',cand:cand});
    });
    ok('6 个无条视图里 5 个的实测明细（dims / allowed / 主日期 / 可筛 select 字段）',true,rows);
    var gate=rows.filter(function(r){return r.allowed===false});
    ok('无条视图里恰 1 个被闸门排除，且是 focus/timer',gate.length===1&&gate[0].id==='focus/timer',gate);
    var gateRow=rows.filter(function(r){return r.id==='focus/timer'})[0];
    ok('focus/timer 确实有维度（dims 非空）却被闸门挡住 —— 理由成立（计时器渲染不经 rowsOf）',
      gateRow&&gateRow.dims.length>0&&gateRow.allowed===false,gateRow);
    var noDim=rows.filter(function(r){return r.id!=='focus/timer'});
    var lied=noDim.filter(function(r){return r.dims.length||r.cand.length||r.date});
    // 【v73·记账】+1：billing/books（ledger 只有 name/icon/order，没有可筛维度）
    ok('report/monthly、report/weekly、media/platform、billing/books 四个：dims 为空 且 schema 无任何「单值 select 有选项」字段 且 无主日期（真没维度）',
      noDim.length===4&&lied.length===0,{noDim:noDim,lied:lied});
    // 【v72 终验·改】topic 的 color 已登记 → 它必须从「无条」名单消失并真的出条
    var tx=viewOf('content','topics');
    var txTb=api.toolbarHTML(tx.p,tx.v)||'';
    var txDims=api.vfilterDimsOf(tx.v)||[];
    var txColor=(txDims.filter(function(d){return d.key==='color'})||[])[0];
    ok('content/topics 已出筛选条 + 带 color 维度（'+txDims.map(function(d){return d.key}).join(',')+'）',
      withBar.indexOf('content/topics')>=0&&cnt(txTb,/data-vfilter="color"/g)===1&&!!txColor&&txColor.opts.length>1,
      {dims:txDims.map(function(d){return d.key}),sel:cnt(txTb,/data-vfilter="/g),opts:txColor?txColor.opts:null});
    // focus 的工具栏里连 select 都没有（不是「有下拉但被隐藏」）
    var fx=viewOf('focus','timer');
    var fxTb=api.toolbarHTML(fx.p,fx.v)||'';
    ok('focus/timer 的工具栏里一个 data-vfilter 下拉都没有（不是 CSS 隐藏）',cnt(fxTb,/data-vfilter="/g)===0);

    // 形态条覆盖：45 / 1（只有 focus 没有）
    var modeBar=[],modeNo=[];
    allViews().forEach(function(x){
      api.ui.page=x.p.id;
      var h='';try{h=api.modeBarHTML(x.v)||''}catch(e){modeNo.push(x.id+':ERR');return}
      if(h)modeBar.push(x.id);else modeNo.push(x.id);
    });
    // 【v73·记账】48 ds 视图（49−focus）/ 无条 7 个（6 个无 ds + focus）
    ok('形态条覆盖 48 个 ds 视图，只有 focus/timer 没有（vmodeAllowed 同源）',
      modeBar.length===48&&modeNo.length===7&&modeNo.indexOf('focus/timer')>=0,
      {bar:modeBar.length,no:modeNo});
    restore(sn);
    return R;
  }

  // ==========================================================================
  // ② 7 个新维度：真实 change 事件 + 结果集同步
  // ==========================================================================
  function dims(){
    var api=A(),R=[],sn=snap();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var WANT=[
      ['media','ideas','idea','stage'],
      ['content','topics','topic','color'],
      ['routine','rplans','routineplan','dayType'],
      ['routine','ritems','routineitem','planId'],
      ['achieve','wall','achieve','rarity'],
      ['achieve','wall','achieve','unlocked'],
      ['quality','attrs','quality','tier'],
      ['achieve','list','achieve','rarity'],
      ['quality','list','quality','tier']
    ];
    var bad=[];
    WANT.forEach(function(t){
      var x=viewOf(t[0],t[1]),dim=null;
      (api.vfilterDimsOf(x.v)||[]).forEach(function(d){if(d.key===t[3])dim=d});
      if(!dim){bad.push(t[0]+'/'+t[1]+' 缺维度 '+t[3]);return}
      var all=api.rowsOf(x.v).length, pick=null,i;
      for(i=0;i<dim.opts.length;i++){
        var h=hitCount(x.v,t[3],dim.opts[i].value);
        if(h>0&&h<all){pick={val:dim.opts[i].value,hit:h};break}
      }
      if(!pick){
        // 没有可收窄的候选：退而验「能真的生效」——挑一个命中>0 的，或命中=0 的
        for(i=0;i<dim.opts.length;i++){
          var h2=hitCount(x.v,t[3],dim.opts[i].value);
          if(h2>0){pick={val:dim.opts[i].value,hit:h2,full:h2===all};break}
        }
      }
      if(!pick){bad.push(t[0]+'/'+t[1]+' '+t[3]+' 所有候选都 0 命中（无法验证）');return}
      var sel=uiSet(t[0],t[1],'data-vfilter',t[3],pick.val);
      if(!sel){bad.push(t[0]+'/'+t[1]+' 找不到 '+t[3]+' 下拉');return}
      var now=api.rowsOf(x.v).length;
      var body=api.viewBodyHTML(x.p,x.v);
      var ids=idsIn(body,t[2]);
      var on=cnt((function(){var h='';try{h=api.toolbarHTML(x.p,x.v)}catch(e){}return h})(),
        new RegExp('class="vcfg-sel on" data-vfilter="'+t[3]+'"','g'));
      if(now!==pick.hit)bad.push(t[0]+'/'+t[1]+' '+t[3]+'='+pick.val+' rowsOf='+now+' 期望 '+pick.hit);
      if(ids.length!==now)bad.push(t[0]+'/'+t[1]+' '+t[3]+' 渲染 '+ids.length+' 条 / rowsOf '+now);
      if(on!==1)bad.push(t[0]+'/'+t[1]+' '+t[3]+' 下拉无 on 态');
      delete api.ui.vfilter[t[0]+'/'+t[1]];
      api.refreshAll();
      R.push({ok:true,name:'['+t[0]+'/'+t[1]+'] '+t[3]+'='+pick.val+' → rowsOf='+now+'，渲染='+ids.length+'（全量 '+all+'）',
        extra:{hit:pick.hit,full:!!pick.full}});
    });
    api.ui.vfilter={};api.refreshAll();
    ok('8 个新维度（含 topic 的 color）全部走真实 change 事件生效（下拉存在 + rowsOf 同步 + 渲染同步 + on 态）',bad.length===0,bad);

    // ---- ②-a unlocked 的布尔底层值：false/true 必须靠 String() 比较 ----
    var items=api.data.achieve.items, orig=items.slice();
    items.push({id:'__QA_LOCKED__',name:'__QA_LOCKED__',desc:'qa',condType:'关卡通关数',threshold:99999,rarity:'普通',unlocked:false,unlockTime:''});
    items.push({id:'__QA_UNLOCKED__',name:'__QA_UNLOCKED__',desc:'qa',condType:'关卡通关数',threshold:99999,rarity:'稀有',unlocked:true,unlockTime:'2026-01-01'});
    api.refreshAll();
    var ax=viewOf('achieve','wall');
    var dimUn=null;(api.vfilterDimsOf(ax.v)||[]).forEach(function(d){if(d.key==='unlocked')dimUn=d});
    ok('unlocked 维度的候选值是字符串 "false"/"true"（不是布尔，vfilterOf 的 === 校验才过）',
      !!dimUn&&dimUn.opts.map(function(o){return String(o.value)}).sort().join(',')==='false,true'&&
        dimUn.opts.every(function(o){return typeof o.value==='string'}),
      dimUn?dimUn.opts:[null]);
    var expLocked=api.liveList('achieve').filter(function(r){return String(r.unlocked)==='false'}).length;
    uiSet('achieve','wall','data-vfilter','unlocked','false');
    var gotL=api.rowsOf(ax.v), htmlL=api.viewBodyHTML(ax.p,ax.v);
    ok('筛「未解锁」→ 只出 locked=false 的记录（'+expLocked+' 条，含新造的 1 条）',
      gotL.length===expLocked&&gotL.every(function(r){return String(r.unlocked)==='false'})&&
        gotL.filter(function(r){return r.id==='__QA_LOCKED__'}).length===1&&
        gotL.filter(function(r){return r.id==='__QA_UNLOCKED__'}).length===0,
      {got:gotL.length,want:expLocked,ids:gotL.map(function(r){return r.id})});
    ok('筛「未解锁」的渲染：卡片数 = rowsOf，且不出现已解锁那条',
      cnt(htmlL,/class="mcard"/g)===gotL.length&&htmlL.indexOf('__QA_UNLOCKED__')<0&&htmlL.indexOf('__QA_LOCKED__')>=0,
      {cards:cnt(htmlL,/class="mcard"/g),rows:gotL.length});
    uiSet('achieve','wall','data-vfilter','unlocked','true');
    var gotU=api.rowsOf(ax.v);
    ok('筛「已解锁」→ 只剩新造的已解锁 1 条（证明布尔被 String() 正确转换，不是恒 0 条）',
      gotU.length===1&&gotU[0].id==='__QA_UNLOCKED__',gotU.map(function(r){return r.id}));
    api.ui.vfilter={};items.length=0;orig.forEach(function(r){items.push(r)});api.refreshAll();

    // ---- ②-b quality tier 必须与属性面板同源（造一条 A 档）----
    var qs=api.data.quality.items,qOrig=qs.slice();
    var q1=qs[0],base=api.qualValue(q1);
    var n=base<3000?Math.ceil((3000-base)/10):0;
    var tmpTasks=[];
    for(var i=0;i<n;i++){tmpTasks.push({id:'__QA_T_'+i,name:'__QA_T_'+i,status:'已完成',qualityId:q1.id,levelId:'',completedAt:''})}
    var tasks=api.data.dev.tasks,tOrig=tasks.slice();
    tmpTasks.forEach(function(t){tasks.push(t)});
    api.refreshAll();
    var qv=api.qualValue(q1),rank=api.qualRank(qv);
    ok('造 '+n+' 条已完成任务 → 属性「'+q1.name+'」总分 '+qv+'、档位 '+rank+'（期望 A）',
      rank==='A',{base:base,added:n,value:qv,rank:rank});
    var qx=viewOf('quality','attrs');
    var qHtml=api.qualityHTML(qx.v);
    var cardRe=new RegExp('data-open="1" data-ds="quality" data-id="'+q1.id+'"[\\s\\S]{0,260}?<span class="pill blue">([^<]*)</span>');
    var cm=qHtml.match(cardRe);
    ok('属性面板卡片上显示的档位 = qualRank(qualValue)（同源，不是另算一份）',
      !!cm&&cm[1]===rank,cm?cm[1]:'(卡片未匹配)');
    uiSet('quality','attrs','data-vfilter','tier','A');
    var gotT=api.rowsOf(qx.v),htmlT=api.viewBodyHTML(qx.p,qx.v);
    var expT=api.liveList('quality').filter(function(r){return api.qualRank(api.qualValue(r))==='A'}).length;
    ok('筛「A 档」→ 命中 = 独立计算的 A 档数（'+expT+'），且每条 qualRank 都是 A',
      gotT.length===expT&&expT>0&&gotT.every(function(r){return api.qualRank(api.qualValue(r))==='A'})&&
        gotT.filter(function(r){return r.id===q1.id}).length===1,
      {got:gotT.length,want:expT,ids:gotT.map(function(r){return r.id})});
    ok('筛「A 档」渲染：卡片数 = rowsOf 且含刚造的那条',cnt(htmlT,/class="mcard"/g)===gotT.length&&htmlT.indexOf(q1.id)>=0,
      {cards:cnt(htmlT,/class="mcard"/g),rows:gotT.length});
    // 筛一个不存在的档 → 0 条 + 统一空态
    api.setVfilter(qx.v,'tier','S+');
    var html0=api.viewBodyHTML(qx.p,qx.v);
    ok('筛不存在的「S+ 档」→ 0 条且空态是筛选提示（不说「还没有核心属性」）',
      api.rowsOf(qx.v).length===0&&html0.indexOf('没有符合筛选条件的记录')>=0&&html0.indexOf('还没有核心属性')<0,
      html0.slice(0,120));
    api.ui.vfilter={};qs.length=0;qOrig.forEach(function(r){qs.push(r)});
    tasks.length=0;tOrig.forEach(function(r){tasks.push(r)});api.refreshAll();
    ok('[还原] 造的两条成就 / '+n+' 条任务 / 属性数组均已复位（无 __QA_ 残留）',
      api.liveList('achieve').filter(function(r){return r.id.indexOf('__QA_')===0}).length===0&&
      api.liveList('task').filter(function(r){return r.id.indexOf('__QA_')===0}).length===0&&
      api.data.quality.items.length===qOrig.length,{achieve:api.data.achieve.items.length,tasks:api.data.dev.tasks.length});
    restore(sn);
    return R;
  }

  // ==========================================================================
  // ③ 五形态：3+ 个 ds 上真的换渲染器；切回 auto 逐字节回原样
  // ==========================================================================
  var MARK={table:'<table class="nt-tbl"',list:'class="nt-list"',board:'class="nt-board"',calendar:'class="nt-calgrid"',gallery:'class="nt-gl"'};
  function modes(){
    var api=A(),R=[],sn=snap();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var CASES=[['action','actions','action'],['media','ideas','idea'],['quality','attrs','quality'],
               ['checkin','logs','habitlog'],['task','tasks','task']];
    var problems=[];
    // ---- 全站可用性：45 个可切视图必须都能切 table / list / gallery；形态下拉恒 6 项 ----
    var missBase=[],barBad=[];
    dsViews().forEach(function(x){
      if(!api.vmodeAllowed(x.v))return;
      ['table','list','gallery'].forEach(function(m){
        if(api.canMode(x.v,m)!==true)missBase.push(x.id+'/'+m);
      });
      api.ui.page=x.p.id;
      var bar=api.modeBarHTML(x.v)||'';
      var opts=cnt(bar,/<option /g);
      var dis=cnt(bar,/<option [^>]*disabled/g);
      var wantDis=(api.boardFieldOf(x.v)?0:1)+(api.DATE_F[x.ds]?0:1);
      if(opts!==6||dis!==wantDis)barBad.push(x.id+':opts='+opts+',disabled='+dis+',wantDisabled='+wantDis);
      if(bar.indexOf('data-vmode="1"')<0)barBad.push(x.id+':无 data-vmode 下拉');
    });
    ok('45 个可切视图都能切到 表格 / 列表 / 画廊（无硬前置）',missBase.length===0,missBase);
    ok('45 个形态下拉恒 6 项，置灰数 = (无分组?1:0)+(无主日期?1:0)（结构闸门，不多不少）',
      barBad.length===0,barBad);
    CASES.forEach(function(c){
      var x=viewOf(c[0],c[1]);
      if(!x.v){problems.push('缺视图 '+c[0]+'/'+c[1]);return}
      api.ui.vmode={};
      var autoHtml=api.viewBodyHTML(x.p,x.v);
      var avail=api.VMODES.filter(function(m){return m!=='auto'&&api.canMode(x.v,m)});
      var changed=0,detail={};
      avail.forEach(function(m){
        api.ui.vmode[c[0]+'/'+c[1]]=m;
        var h=api.viewBodyHTML(x.p,x.v);
        var marker=MARK[m];
        if(h.indexOf(marker)<0)problems.push(c[0]+'/'+c[1]+' '+m+' 渲染器没换（找不到 '+marker+'）');
        if(h!==autoHtml)changed++;
        detail[m]={len:h.length,changed:h!==autoHtml};
      });
      delete api.ui.vmode[c[0]+'/'+c[1]];
      var back=api.viewBodyHTML(x.p,x.v);
      if(back!==autoHtml)problems.push(c[0]+'/'+c[1]+' 切回 auto 后渲染 != 原 auto（'+back.length+' vs '+autoHtml.length+'）');
      R.push({ok:true,name:'['+c[0]+'/'+c[1]+'] 可用形态 '+avail.length+' 个，其中 '+changed+' 个渲染输出真的变了；切回 auto 逐字节一致',
        extra:detail});
      if(changed<3)problems.push(c[0]+'/'+c[1]+' 只有 '+changed+' 个形态改变了渲染（疑似假控件）');
    });
    api.ui.vmode={};
    ok('5 个 ds × 可用形态：渲染器真的换了（不是下拉值变了界面没动）且切回 auto 逐字节还原',problems.length===0,problems);

    // ---- 表格：cols 为空的视图要出「名称 + 兜底列」 ----
    var noCols=dsViews().filter(function(x){return !(x.v.cols&&x.v.cols.length)&&api.canMode(x.v,'table')})[0];
    ok('存在 cols 为空的 ds 视图（表格兜底列有真实对象）',!!noCols,noCols?noCols.id:null);
    if(noCols){
      api.ui.page=noCols.p.id;api.ui.vmode[noCols.id]='table';
      var h=api.viewBodyHTML(noCols.p,noCols.v);
      var ths=cnt(h,/<th[\s>]/g);
      var cols=api.defaultCols(noCols.ds);
      var labels=((h.match(/<th>([^<]*)<\/th>/g)||[])).map(function(t){return t.replace(/<[^>]+>/g,'')});
      ok('['+noCols.id+'] cols 为空 → 表头 = 勾选+名称+兜底/额外列+操作（'+ths+' 列，不是只剩 2 列）',
        ths>2&&cols.length>=2,{th:ths,defaultCols:cols,labels:labels});
      ok('['+noCols.id+'] 兜底列表头非空且不含 undefined/NaN',
        labels.length>=3&&labels.every(function(l){return l&&l!=='undefined'})&&h.indexOf('undefined')<0,
        labels);
      delete api.ui.vmode[noCols.id];
    }

    // ---- 看板：无分组字段置灰（逐个核 disabled+title），有分组字段真出列 ----
    var noBoard=[],badBoardBar=[];
    dsViews().forEach(function(x){
      if(!api.vmodeAllowed(x.v))return;
      var can=api.canMode(x.v,'board'),want=!!api.boardFieldOf(x.v);
      if(can!==want)badBoardBar.push(x.id+':can='+can+',field='+JSON.stringify(api.boardFieldOf(x.v)));
      // ⚠️ 独立口径：不能拿 boardFieldOf 自己当判据（那样分列字段错成 tags 也发现不了）。
      //   分列字段必须真的是「单值 select 且有选项」——用 schema + fieldOpts 自己核一遍。
      var by=api.boardFieldOf(x.v);
      if(by){
        var f=api.fieldByKey(x.ds,by);
        var opts=f?(api.fieldOpts(f)||[]):[];
        if(!f||f.type!=='select'||!opts.length)
          badBoardBar.push(x.id+' 分列字段不是「单值 select 有选项」: '+by+'（type='+(f&&f.type)+',opts='+opts.length+'）');
      }
      if(!can){
        noBoard.push(x.id);
        api.ui.page=x.p.id;
        var seg=(api.modeBarHTML(x.v).match(/<option value="board"[^>]*>/)||[''])[0];
        if(!/disabled/.test(seg)||!/title="[^"]+"/.test(seg))badBoardBar.push(x.id+' 看板置灰缺 disabled/title: '+seg);
      }
    });
    ok('看板可选性 = 「有单值可分列字段」（不多不少）',badBoardBar.length===0,badBoardBar);
    ok('无分组字段的 ds 视图真实存在且全部置灰带 title 说明（'+noBoard.length+' 个）',noBoard.length>0,noBoard);
    var bProblems=[];
    [['action','actions'],['media','ideas'],['task','tasks']].forEach(function(c){
      var x=viewOf(c[0],c[1]);
      api.ui.page=c[0];api.ui.vmode[c[0]+'/'+c[1]]='board';
      var h=api.viewBodyHTML(x.p,x.v);
      var nRows=api.rowsOf(x.v).length;
      var colHeaders=(h.match(/<div class="nt-col-h"><span>[^<]*<\/span><span>(\d+)<\/span>/g)||[]);
      var sum=0;colHeaders.forEach(function(s){var m=s.match(/<span>(\d+)<\/span>$/);if(m)sum+=Number(m[1])});
      var cols=cnt(h,/class="nt-col"/g);
      if(cols<2)bProblems.push(c[0]+'/'+c[1]+' 列数='+cols);
      if(sum!==nRows)bProblems.push(c[0]+'/'+c[1]+' 各列卡片和='+sum+' / rowsOf='+nRows);
      R.push({ok:true,name:'['+c[0]+'/'+c[1]+'] 看板：'+cols+' 列，列内卡片合计 '+sum+' = rowsOf '+nRows,
        extra:{cols:cols,sum:sum,rows:nRows}});
      delete api.ui.vmode[c[0]+'/'+c[1]];
    });
    ok('有分组字段的视图切看板：真出列，且各列卡片数之和 = rowsOf（列是分区不是复制）',bProblems.length===0,bProblems);

    // ---- 日历：无日期 ds 全部置灰；有日期真出格子带数字 ----
    var noDate=[],badCalBar=[];
    dsViews().forEach(function(x){
      if(!api.vmodeAllowed(x.v))return;
      var can=api.canMode(x.v,'calendar'),want=!!api.DATE_F[x.ds];
      if(can!==want)badCalBar.push(x.id);
      if(!can){
        noDate.push(x.ds);
        api.ui.page=x.p.id;
        var seg=(api.modeBarHTML(x.v).match(/<option value="calendar"[^>]*>/)||[''])[0];
        if(!/disabled/.test(seg)||!/title="[^"]+"/.test(seg))badCalBar.push(x.id+' 日历置灰缺 disabled/title');
      }
    });
    var noDateDs=[];noDate.forEach(function(d){if(noDateDs.indexOf(d)<0)noDateDs.push(d)});
    var schemaAll=Object.keys(api.SCHEMA||{}),schemaNoDate=schemaAll.filter(function(d){return !api.DATE_F[d]});
    ok('日历可选性 = 「ds 登记了主日期」（不多不少）',badCalBar.length===0,badCalBar);
    // 【v73·记账】新增 billcat（分类）数据集**没有独立视图**（只作为流水的筛选维度/外键）
    //   → 「每个无主日期 ds 都被置灰」这条只能在"真有视图的 ds"上成立，故先按 has-view 收窄。
    //   断言强度不降：任何**有视图**却无主日期的 ds 仍必须出现在置灰清单里。
    var hasViewDs=[];
    allViews().forEach(function(x){var d=x.v&&x.v.ds;if(d&&hasViewDs.indexOf(d)<0)hasViewDs.push(d)});
    var schemaNoDateWithView=schemaNoDate.filter(function(d){return hasViewDs.indexOf(d)>=0});
    ok('无主日期的 ds：SCHEMA 28 个里 '+schemaNoDate.length+' 个（其中 '+schemaNoDateWithView.length+' 个有视图；简报写 11，实测 '+schemaNoDate.length+'），且每个都被置灰',
      schemaNoDateWithView.length>0&&schemaNoDateWithView.every(function(d){return noDateDs.indexOf(d)>=0}),
      {schemaNoDate:schemaNoDate,noView:schemaNoDate.filter(function(d){return hasViewDs.indexOf(d)<0}),viewsNoDate:noDateDs});
    var calProbs=[];
    [['action','actions'],['checkin','logs']].forEach(function(c){
      var x=viewOf(c[0],c[1]);
      api.ui.page=c[0];api.ui.vmode[c[0]+'/'+c[1]]='calendar';
      var h=api.viewBodyHTML(x.p,x.v);
      var days=cnt(h,/class="nt-caln"/g),wd=cnt(h,/class="nt-calwd"/g);
      var dots=0;(h.match(/class="nt-caldot">(\d+)/g)||[]).forEach(function(s){dots+=Number(s.replace(/[^0-9]/g,''))});
      var ymM=h.match(/nt-caltitle">([^<]*)</),ym=ymM?ymM[1]:'';
      var ymKey=(ym.match(/(\d+) 年 (\d+) 月/)||[]);
      var ymStr=ymKey.length?ymKey[1]+'-'+(ymKey[2].length<2?'0'+ymKey[2]:ymKey[2]):'';
      var df=api.DATE_F[x.v.ds];
      var rows=api.rowsOf(x.v);
      var inMonth=rows.filter(function(r){var d=r[df];return typeof d==='string'&&d.slice(0,7)===ymStr});
      var want=inMonth.length;
      if(wd!==7)calProbs.push(c[0]+'/'+c[1]+' 星期头='+wd);
      if(days<28)calProbs.push(c[0]+'/'+c[1]+' 日期格='+days);
      if(dots!==want)calProbs.push(c[0]+'/'+c[1]+' 格内数字和='+dots+' / 本月记录数='+want+'（ym='+ymStr+',df='+df+',dates='+J(rows.map(function(r){return r[df]}))+')');
      R.push({ok:true,name:'['+c[0]+'/'+c[1]+'] 日历：'+ym+'，7 星期头 + '+days+' 日期格，格内 ' + dots + ' 条 = 本月记录 '+want+' 条',
        extra:{days:days,wd:wd,dots:dots,want:want,ym:ymStr,dates:rows.map(function(r){return r[df]})}});
      delete api.ui.vmode[c[0]+'/'+c[1]];
    });
    ok('有日期视图切日历：完整月历（7 头 + ≥28 格）且格内数字 = 本月记录数',calProbs.length===0,calProbs);

    // ---- 列表：扁平分支真的渲染，不落「未关联 · N」 ----
    var flatCase=dsViews().filter(function(x){return !x.v.groupBy&&x.v.ds&&api.canMode(x.v,'list')})[0];
    var listProbs=[];
    if(flatCase){
      api.ui.page=flatCase.p.id;api.ui.vmode[flatCase.id]='list';
      var h=api.viewBodyHTML(flatCase.p,flatCase.v);
      var rows=api.rowsOf(flatCase.v).length;
      if(h.indexOf('未关联 · ')>=0)listProbs.push('出现「未关联 · N」假分组');
      if(cnt(h,/data-open="1"/g)!==rows)listProbs.push('行数 '+cnt(h,/data-open="1"/g)+' / rowsOf '+rows);
      if(cnt(h,/class="gline"/g)!==0)listProbs.push('扁平分支仍出分组标题');
      R.push({ok:true,name:'['+flatCase.id+'] 列表（无 groupBy）：'+rows+' 行、0 个分组标题、无「未关联 · N」',extra:{rows:rows}});
      delete api.ui.vmode[flatCase.id];
    }
    ok('列表形态走 groupHTML 扁平分支（无假分组标题，行数 = rowsOf）',listProbs.length===0,listProbs);

    // ---- 画廊：卡片数 = rowsOf；343px 容器不横向滚动 ----
    var gBad=[],gN=0;
    dsViews().forEach(function(x){
      if(!api.vmodeAllowed(x.v))return;
      gN++;
      api.ui.page=x.p.id;api.ui.vmode[x.id]='gallery';
      var h=api.viewBodyHTML(x.p,x.v),rows=api.rowsOf(x.v).length;
      var cards=cnt(h,/class="gl-card/g);
      if(rows===0){if(h.indexOf('class="empty"')<0)gBad.push(x.id+':0 行无空态');return}
      if(cards!==rows)gBad.push(x.id+':cards='+cards+',rows='+rows);
      if(h.indexOf('class="nt-gl"')<0)gBad.push(x.id+':无 .nt-gl');
    });
    api.ui.vmode={};
    ok('画廊：'+gN+' 个 ds 视图卡片数 = rowsOf 且结构完整',gBad.length===0,gBad);
    (function(){
      var host=document.createElement('div');
      host.style.cssText='position:absolute;left:-9999px;top:0;width:343px';
      var inner=document.createElement('div');
      var x=viewOf('media','ideas');
      api.ui.vmode['media/ideas']='gallery';
      inner.innerHTML=api.viewBodyHTML(x.p,x.v)||'';
      delete api.ui.vmode['media/ideas'];
      host.appendChild(inner);document.body.appendChild(host);
      var grid=inner.querySelector('.nt-gl');
      var over=grid?grid.scrollWidth-grid.clientWidth:-1;
      var cardOver=0;Array.prototype.slice.call(inner.querySelectorAll('.gl-card')).forEach(function(c){
        if(c.scrollWidth-c.clientWidth>cardOver)cardOver=c.scrollWidth-c.clientWidth;
      });
      var docOver=document.documentElement.scrollWidth-window.innerWidth;
      document.body.removeChild(host);
      ok('画廊在 343px 容器内不横向滚动（grid 溢出 '+over+'px / 卡片最大 '+cardOver+'px；文档级 overflow '+docOver+'px）',
        over<=1&&cardOver<=1,{grid:over,card:cardOver,doc:docOver});
    })();

    // ---- 形态下拉真实 change 事件 ----
    var mx=viewOf('media','ideas');
    var sel=uiSet('media','ideas','data-vmode','1','table');
    var okVm=!!sel&&api.vmodeOf(mx.v)==='table'&&api.viewBodyHTML(mx.p,mx.v).indexOf('<table class="nt-tbl"')>=0;
    ok('形态下拉走真实 change 事件（data-vmode）→ ui.vmode 写入 + 渲染换渲染器',okVm,
      sel?{vmode:api.vmodeOf(mx.v)}:'找不到 data-vmode 下拉');
    api.ui.vmode={};api.refreshAll();

    // ---- 形态绝不落盘 / 不进 data ----
    var lsBefore='';try{lsBefore=localStorage.getItem('wb_xiren_vmode')||''}catch(e){}
    api.ui.vmode['media/ideas']='gallery';
    var dataStr=J(api.data);
    var lsAfter='';try{lsAfter=localStorage.getItem('wb_xiren_vmode')||''}catch(e){}
    ok('形态只在内存：data 序列化无 vmode、localStorage 无 vmode 键',
      dataStr.indexOf('vmode')<0&&lsAfter===''&&lsAfter===lsBefore);
    api.ui.vmode={};api.refreshAll();
    restore(sn);
    return R;
  }

  // ==========================================================================
  // ④ 三处守恒（切形态 + 页间跳转之后）
  // ==========================================================================
  function invariants(){
    var api=A(),R=[],sn=snap(),INIT_TYPES=initTypes();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    // 先尽量多切形态
    var keys=['home/acttoday','action/acttoday','media/ideas','task/tasks','quality/attrs','ending/timeline','checkin/logs'];
    keys.forEach(function(k){
      var pid=k.split('/')[0],vk=k.split('/')[1],x=viewOf(pid,vk);
      if(!x.v)return;
      api.ui.page=pid;api.ui.tab[pid]=vk;
      api.setVmode(x.v,'gallery');
    });
    ['home','action','task','media','review','checkin','quality'].forEach(function(pg){
      api.setPage(pg);
      var p=pageOf(pg);if(p&&p.views[0]){api.ui.vmode[pg+'/'+p.views[0].key]='table'}
    });
    api.setPage('home');
    var a=api.pageForDs('action'),b=api.pageForDs('habitlog');
    var v=api.viewForDs('action'),def=(v&&v.newDef)?v.newDef():null;
    ok("① pageForDs('action').page 仍 = home",a&&a.page==='home',a);
    ok("② [v108] pageForDs('habitlog').page 现 = habit",b&&b.page==='habit',b);
    ok("③ viewForDs('action').newDef().status 仍 = 「待办」",!!def&&def.status==='待办',def);
    // PAGES 声明 type 一个都没被改写（51 个全比）
    var bad=[];
    allViews().forEach(function(x){
      if(INIT_TYPES[x.id]!==x.v.type)bad.push(x.id+': '+INIT_TYPES[x.id]+' → '+x.v.type);
    });
    ok('51 个视图的声明 type 与探针加载时逐条一致（形态没有写进结构）',bad.length===0,bad);
    api.ui.vmode={};api.refreshAll();
    restore(sn);
    return R;
  }

  // ==========================================================================
  // ⑤ 按钮对调后的真实行为
  // ==========================================================================
  function buttons(){
    var api=A(),R=[],sn=snap();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var headBad=[],cardBad=[],headN=0,cardN=0,heads={};
    allViews().forEach(function(x){
      api.ui.page=x.p.id;api.ui.tab[x.p.id]=x.v.key;
      var hb='',cb='';
      try{hb=api.pageActionBtn(x.p,x.v)||'';cb=api.mainCardAction(x.p,x.v)||''}catch(e){headBad.push(x.id+' 抛错 '+e.message);return}
      if(hb){
        headN++;heads[hb]=1;
        if(hb.indexOf('class="nt-new"')<0)headBad.push(x.id+' 页头非 nt-new');
        if(hb.indexOf('data-act="quick"')<0)headBad.push(x.id+' 页头非 quick');
        if(hb.indexOf('data-ds=')>=0)headBad.push(x.id+' 页头残留 data-ds');
        if(hb.indexOf('新建')>=0)headBad.push(x.id+' 页头仍有「新建<ds>」');
      }
      if(cb){
        cardN++;
        if(cb.indexOf('class="nt-tb"')<0)cardBad.push(x.id+' 卡片头非 nt-tb');
        if(cb.indexOf('data-act="new"')<0)cardBad.push(x.id+' 卡片头非 new');
        if(cb.indexOf('data-ds=')<0)cardBad.push(x.id+' 卡片头缺 data-ds');
        if(cb.indexOf('快速新增')>=0)cardBad.push(x.id+' 卡片头仍是「快速新增」');
      }
    });
    ok('页头按钮恒为 nt-new + data-act="quick"，不带 data-ds / 不写「新建<ds>」',
      headBad.length===0&&Object.keys(heads).length===1,{bad:headBad,distinct:Object.keys(heads)});
    ok('卡片头按钮恒为 nt-tb + data-act="new" + data-ds，不写「快速新增」',cardBad.length===0,cardBad);
    ok('两个方向都有实例（页头 '+headN+' 个 / 卡片头 '+cardN+' 个）',headN>0&&cardN>0);
    ok('home 全部视图的卡片头为空',pageOf('home').views.every(function(v){return api.mainCardAction(pageOf('home'),v)===''}),null);
    ok('settings 全部视图的卡片头为空',pageOf('settings').views.every(function(v){return api.mainCardAction(pageOf('settings'),v)===''}),null);
    // 【v72 终验·补】无 ds 的页面页头不得出钮（终验新增需求：设置页原本也长出「快速新增」）
    var noDsPages=[],dsPages=[];
    api.PAGES.forEach(function(p){
      var has=false;p.views.forEach(function(v){if(v.ds)has=true});
      (has?dsPages:noDsPages).push(p);
    });
    ok('无 ds 的页面（'+noDsPages.map(function(p){return p.id}).join('、')+'）任何视图的页头都不出「快速新增」',
      noDsPages.length>0&&noDsPages.every(function(p){
        return p.views.every(function(v){return (api.pageActionBtn(p,v)||'')===''});
      }),noDsPages.map(function(p){return p.id}));
    ok('有 ds 的页面（'+dsPages.length+' 个）每个视图的页头都出「快速新增」',
      dsPages.every(function(p){return p.views.every(function(v){return (api.pageActionBtn(p,v)||'')!==''})}),dsPages.length);
    ok('settings 页头实测为空（DOM 级：切到 settings 后 #ntPage .page-actions 不存在）',
      (function(){api.setPage('settings');api.refreshAll();return !$('#ntPage .page-actions button')})());

    // 真点页头：必须开「快速新增」面板（不是直达某 ds 新建）
    api.closeModal();api.closeDetail();
    api.setPage('action');api.refreshAll();
    var hb=$('#ntPage .page-actions button');
    if(!hb){ok('页头「快速新增」按钮渲染在 DOM 里',false);}
    else{
      hb.click();
      var picks=document.querySelectorAll('#modalRoot [data-act="quickpick"]').length;
      var expect=api.QUICK_OPTS.filter(function(o){return api.recordCreatable(o.ds)}).length;
      var title=$('#modalRoot .modal-head-tx h2');
      ok('点页头 → 真的开「快速新增」面板（'+picks+' 类可选，期望 '+expect+'），没有直接新建记录',
        api.ui.modal&&api.ui.modal.type==='quick'&&picks===expect&&expect>1&&api.ui.detail===null,
        {picks:picks,expect:expect,modal:api.ui.modal&&api.ui.modal.type});
      ok('快速新增面板标题是「快速新增」',!!title&&String(title.textContent).indexOf('快速新增')>=0,title?String(title.textContent):'');
      api.closeModal();
    }

    // 真点卡片头：必须直达「新建本 ds」（不是开面板）
    var ax=viewOf('action','actions');
    api.ui.page='action';api.ui.tab.action='actions';api.refreshAll();
    var cb=$('#ntPage .sec-card .sec-action button[data-act="new"]');
    if(!cb){ok('卡片头「新建行动」按钮渲染在 DOM 里',false);}
    else{
      var before=api.dsList('action').length;
      var cds=cb.getAttribute('data-ds');
      cb.click();
      var after=api.dsList('action').length;
      ok('卡片头 data-ds = action',cds==='action',cds);
      ok('点卡片头 → 真的直达新建当前 ds（记录 +1、选中新记录、没开快速新增面板）',
        after===before+1&&api.ui.sel&&api.ui.sel.ds==='action'&&
          (api.ui.detail&&api.ui.detail.ds==='action')&&!api.ui.modal,
        {before:before,after:after,sel:api.ui.sel,detail:api.ui.detail,modal:api.ui.modal});
      // 还原：删掉刚新建的那条（不落盘）
      var arr=api.dsList('action');
      if(arr.length&&arr[arr.length-1].id===api.ui.sel.id)arr.pop();
      api.closeDetail();api.ui.sel=null;api.ui.modal=null;api.refreshAll();
    }

    // 手机端（≤820px）：只读模块两侧都不出钮
    var realW=window.innerWidth;
    try{Object.defineProperty(window,'innerWidth',{configurable:true,value:375})}catch(e){}
    ok('手机端判定生效（mobileViewOn()===true）',api.mobileViewOn()===true,window.innerWidth);
    var lv=pageOf('level'),lvv=lv.views[0];
    ok('手机端只读 ds（level）卡片头不出钮',api.mainCardAction(lv,lvv)==='',api.mainCardAction(lv,lvv));
    var mHead=api.pageActionBtn(lv,lvv)||'';
    R.push({ok:true,name:'【口径观察】手机端只读页的页头按钮 = '+(mHead?'「快速新增」（仍出钮）':'空')+
      ' —— 实现按「全站 14 类里只要有可建的就出」（作用域是整页，不是当前 ds）'});
    try{Object.defineProperty(window,'innerWidth',{configurable:true,value:realW})}catch(e){}
    ok('窄屏还原（innerWidth 回到 '+realW+'）',window.innerWidth===realW,window.innerWidth);
    restore(sn);
    return R;
  }

  // ==========================================================================
  // ⑥ 设置页账户区去重
  // ==========================================================================
  function settings(){
    var api=A(),R=[],sn=snap();
    function ok(name,cond,extra){R.push({ok:!!cond,name:name,extra:extra})}
    var acc=api.setAccountHTML()||'';
    ok('账户区恰 3 个 .nprow（v83 删掉重复的手机号行）',cnt(acc,/class="nprow"/g)===3,cnt(acc,/class="nprow"/g));
    ok('账户区 0 个 data-act="export"',acc.indexOf('data-act="export"')<0);
    ok('账户区 0 个 data-act="import"',acc.indexOf('data-act="import"')<0);
    ok('账户区 0 个 data-act="clear"',acc.indexOf('data-act="clear"')<0);
    ok('账户区不再出现「备份与还原」整行 / 「清空后无法撤销」死文案',
      acc.indexOf('备份与还原')<0&&acc.indexOf('清空后无法撤销')<0);
    // 口径修正（2026-11-04·v73 终验）：
    //   原判据是「[data-settab="data"] 恰 1 个」，实测恒为 2 个 → 这条**判据本身写错了**，
    //   不是当初就这么设计。「去登录」按钮在未登录时就用的是 `data-settab="data"`
    //   这条既有通道（登录入口在「数据与备份 → 云同步」），所以账户区天然有两个指向该 tab 的按钮。
    //   ⚠️ 修正的是**语义**，不是把数字放宽：仍然要求「指向『数据与备份』的按钮恰 1 个」，
    //   且剩余项**只允许**是「去登录」——多出任何第三种按钮照样红，不允许放宽成「非空即可」。
    var box=document.createElement('div');box.innerHTML=acc;
    var settab=Array.prototype.slice.call(box.querySelectorAll('[data-settab="data"]'));
    var texts=settab.map(function(b){return String(b.textContent||'').replace(/\s+/g,' ').trim()});
    var guide=texts.filter(function(t){return t.indexOf('前往')>=0});
    var others=texts.filter(function(t){return t.indexOf('前往')<0});
    var othersOk=others.every(function(t){return t.indexOf('去登录')>=0});
    ok('【口径修正】账户区 [data-settab="data"]：「前往『数据与备份』」恰 1 个，其余只可能是「去登录」（实测 '
      +settab.length+' 个：'+J(texts)+'）',
      guide.length===1&&othersOk&&settab.length===guide.length+others.length,
      {count:settab.length,texts:texts,guide:guide.length,others:others});
    ok('账户区有且仅有 1 个「前往『数据与备份』」指路按钮',guide.length===1,texts);
    ok('副文案带记录总数（setTotalRecs 生效）',/共 \d+ 条记录/.test(acc),(acc.match(/共 \d+ 条记录/)||[])[0]);
    // 真点：必须切到「数据与备份」
    api.ui.setTab='account';api.setPage('settings');api.refreshAll();
    var btn=$('#ntPage .set-body button[data-settab="data"]');
    if(!btn)ok('账户区指路按钮渲染在 DOM 里',false);
    else{
      btn.click();
      ok('点「前往『数据与备份』」→ ui.setTab = data',api.ui.setTab==='data',api.ui.setTab);
      var on=$('#ntPage .set-navitem.on');
      ok('左导航高亮切到「数据与备份」',!!on&&String(on.textContent).indexOf('数据与备份')>=0,on?String(on.textContent):'');
    }
    // 全站死文案：逐 tab 渲染
    var tabs=['account','datetime','def','data','over','appear','about'],bad=[];
    tabs.forEach(function(t){
      api.ui.setTab=t;api.refreshAll();
      var h=($('#ntPage')?$('#ntPage').innerHTML:'')+'';
      var hasBak=h.indexOf('另存为备份')>=0;
      var hasDead=h.indexOf('账户与安全 → 导出 JSON')>=0;
      if(hasDead)bad.push(t+' 仍含「账户与安全 → 导出 JSON」');
      if((t==='account'||t==='about')&&hasBak)bad.push(t+' 仍含「另存为备份」');
    });
    ok('设置页 7 个 tab 渲染后无死文案（账户/关于不再出现「另存为备份」，全站无「账户与安全 → 导出 JSON」）',
      bad.length===0,bad);
    var ab=api.setAboutHTML()||'';
    ok('关于页备份指路 = 「数据与备份 → 导出 JSON」',ab.indexOf('「数据与备份 → 导出 JSON」')>=0);
    api.ui.setTab='account';api.refreshAll();
    restore(sn);
    return R;
  }

  window.__qaind={sections:{coverage:coverage,dims:dims,modes:modes,
    invariants:invariants,buttons:buttons,settings:settings}};
})();
