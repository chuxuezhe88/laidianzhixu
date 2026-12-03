// _qa/port25_probe.js —— 【2026-10-22·侧栏成长组重排】行为探针
// 覆盖：① #ntTree 导航顺序与 PAGES 顶层一致；② 成长组 9 页 label 顺序；
//       ③ 逐页点击不白屏 / 无脏值；④ pageForDs 归属不变；⑤ action/checkin 侧栏徽标不受顺序影响。
// 口径：全部按真实 DOM + 真实 click 事件；只读，不改数据。
(function(){
  'use strict';
  // 【v71】成长组末尾追加 countdown（倒数纪念日）→ 19 → 20 页
  // 【v73·记账】billing 追加在最末（生活组）；既有 20 页顺序逐字未动
  var PAGES_TOP=['home','action','checkin','focus','task','habit','routine','level','report','review','countdown',
    'quality','achieve','ending','library','knowledge','qa','content','media','settings','billing'];
  var GROWTH=['action','checkin','focus','task','habit','routine','level','report','review','countdown'];
  var GROWTH_LABELS=['行动','打卡','番茄钟','任务','习惯','作息','关卡','复盘','校准区','倒数纪念日'];
  // 重排前实测归属（工程师实测 + QA 基线复核）：顺序变化不得改变 pageForDs 结果
  var DS_EXPECT={
    action:'home/acttoday',
    task:'home/taskdue',
    habit:'habit/habits',
    habitlog:'action/logs',
    level:'level/board',
    routineplan:'routine/rplans',
    pomodoro:'focus/timer',
    quality:'quality/attrs',
    ending:'ending/board'
  };

  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  // 导航项文本 = 第一个非计数 span（徽标在 span.cnt 里，不能并入 label）
  function labelOf(el){
    var sp=el?el.querySelector('span:not(.cnt)'):null;
    return tx(sp||el);
  }
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function pageById(id){
    var out=null;
    A().PAGES.forEach(function(p){if(p.id===id)out=p});
    return out;
  }

  // ===== ① 侧栏导航顺序 =====
  function navChecks(){
    var R={},api=A();
    var links=$$('#ntTree .nav-link');
    R.domIds=links.map(function(e){return e.getAttribute('data-page')});
    R.domLabels=links.map(labelOf);
    R.domCount=links.length;
    R.groupLabels=$$('#ntTree .nav-label').map(tx);
    // 成长组 = PAGES 中 group==='成长' 的页，DOM 顺序必须与 PAGES 顺序一致
    R.growthIds=[];
    R.growthLabels=[];
    links.forEach(function(e){
      var id=e.getAttribute('data-page'),p=pageById(id);
      if(p&&p.group==='成长'){R.growthIds.push(id);R.growthLabels.push(labelOf(e))}
    });
    R.homeFirst=R.domIds[0]==='home';
    // 【v71】成长组最后一页改为 countdown（倒数纪念日）；review 变成倒数第二
    R.reviewLastGrowth=R.growthIds[R.growthIds.length-2]==='review'&&R.growthIds[R.growthIds.length-1]==='countdown';
    // 交叉校验：DOM 顺序 = api.PAGES 顺序
    R.pagesIds=api.PAGES.map(function(p){return p.id});
    R.domEqPages=JSON.stringify(R.domIds)===JSON.stringify(R.pagesIds);
    R.bad=badTokens($('#ntTree'));
    return R;
  }

  // ===== ② pageForDs 归属（全量 SCHEMA 数据集）=====
  function pageForDsChecks(){
    var api=A(),R={map:{},viewMap:{},count:0,missing:[]};
    var keys=Object.keys(api.SCHEMA||{});
    R.count=keys.length;
    keys.forEach(function(ds){
      var pd=api.pageForDs(ds);
      R.map[ds]=pd?pd.page+'/'+pd.tab:null;
      var vd=api.viewForDs?api.viewForDs(ds):null;
      R.viewMap[ds]=vd?vd.key:null;
      if(!pd)R.missing.push(ds);
    });
    R.expect=DS_EXPECT;
    return R;
  }

  // ===== ③ 侧栏徽标（action / checkin）=====
  function badgeChecks(){
    var api=A(),R={};
    function one(id){
      var el=$('#ntTree .nav-link[data-page="'+id+'"] .cnt');
      return {dom:el?tx(el):null,expect:String(api.sideBadge(id)||''),has:!!el};
    }
    R.action=one('action');
    R.checkin=one('checkin');
    // 徽标数量=2 说明没有被重排弄丢/串位
    R.cntNodes=$$('#ntTree .nav-link .cnt').length;
    return R;
  }

  // ===== ④ 逐页点击：不白屏 / 无脏值 =====
  function clickChecks(){
    var api=A(),R={pages:{},order:[]};
    PAGES_TOP.forEach(function(id){
      var link=$('#ntTree .nav-link[data-page="'+id+'"]');
      R.order.push(!!link);
      if(link)link.click();
      var main=$('#ntPage');
      R.pages[id]={
        page:api.ui.page,
        len:tx(main).length,
        title:tx($('#ntPage .page-primary .sec-head h3')),
        bad:badTokens(main)
      };
    });
    return R;
  }

  window.__port25probe={
    navChecks:navChecks,
    pageForDsChecks:pageForDsChecks,
    badgeChecks:badgeChecks,
    clickChecks:clickChecks,
    PAGES_TOP:PAGES_TOP,
    GROWTH:GROWTH,
    GROWTH_LABELS:GROWTH_LABELS
  };
})();
