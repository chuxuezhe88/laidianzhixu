// _qa/droptodo_probe.js —— 删除「待办 todayitem」与「缺陷 bug」两个数据集 专项探针
// 覆盖：视图清单 · 残留 tab 回落 · SCHEMA/常量表清键 · 源码零点引用 · STRUCT 白名单契约 ·
//       migrateTodayBug() · 首页「今日到期任务」卡片 · 设置页/仪表盘/快捷新增文案 ·
//       全站遍历 · task 页四视图侧区渲染
// ⚠️ 本文件禁止出现 script 闭合标签样式子串（会截断内联脚本块），注释里也别写。
// ⚠️ 禁止 out.x = safe(function(){ ... return out }) 这种循环引用（JSON.stringify 抛 circular 会静默中断）。
// ⚠️ 探针读源码文本用 window.__qaSrc（由 runner 注入的真实 html 全文），这是防白屏断言的核心。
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
  function pad2(n){return n<10?'0'+n:''+n}
  function ymd(d){return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())}
  function today(){return ymd(new Date())}
  function addDays(s,n){
    var p=String(s).split('-'),d=new Date(+p[0],+p[1]-1,+p[2]);
    d.setDate(d.getDate()+n);return ymd(d);
  }
  function goto(pid,vkey){
    var api=A();
    api.ui.page=pid;api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }

  // ---------- 1) 视图清单：全站 31，task 页恰 tasks+habits ----------
  function viewChecks(){
    var api=A(),R={};
    var page=api.PAGES.filter(function(p){return p.id==='task'})[0];
    R.pageFound=!!page;
    R.count=page?page.views.length:0;
    R.keys=page?page.views.map(function(v){return v.key}):[];
    R.labels=page?page.views.map(function(v){return v.label}):[];
    R.dss=page?page.views.map(function(v){return v.ds||null}):[];
    // 全站反查：不得再有键为 todo / bugs 的视图，也不得再有 ds 为 todayitem / bug 的视图
    R.anyTodoKey=false;R.anyBugsKey=false;R.anyTodayitemDs=false;R.anyBugDs=false;
    var labelHits=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        if(v.key==='todo')R.anyTodoKey=true;
        if(v.key==='bugs')R.anyBugsKey=true;
        if(v.ds==='todayitem')R.anyTodayitemDs=true;
        if(v.ds==='bug')R.anyBugDs=true;
        if(v.label==='待办'||v.label==='缺陷')labelHits.push(p.id+'/'+v.key+'='+v.label);
      });
    });
    R.removedLabelHits=labelHits;
    R.totalViews=0;
    R.perPage={};
    api.PAGES.forEach(function(p){R.totalViews+=p.views.length;R.perPage[p.id]=p.views.length});
    // 反向断言：不能误伤 tasks / habits / 其它页的同名标签
    R.tasksAlive=R.keys.indexOf('tasks')>=0;
    // 【第十一批】habits 已迁到 habit 页 → 反向断言改为全站查找该视图键
    R.habitsAlive=false;
    api.PAGES.forEach(function(p){p.views.forEach(function(v){if(v.key==='habits')R.habitsAlive=true})});
    R.listLabelElsewhere=[];
    api.PAGES.forEach(function(p){p.views.forEach(function(v){
      if(v.label==='列表')R.listLabelElsewhere.push(p.id+'/'+v.key);
    })});
    // pageForDs / viewForDs 对已删 ds 必须返回 null（不留死入口）
    R.pageForTodayitem=api.pageForDs('todayitem')||null;
    R.pageForBug=api.pageForDs('bug')||null;
    R.viewForTodayitem=!!api.viewForDs('todayitem');
    R.viewForBug=!!api.viewForDs('bug');
    return R;
  }

  // ---------- 2) 老用户 ui.tab.task = 'todo' / 'bugs' 残留 → 回落不白屏 ----------
  function staleTabChecks(){
    var api=A(),R={stale:[]},main=$('#ntPage');
    ['todo','bugs'].forEach(function(bad){
      var o={key:bad};
      api.setPage('task');
      api.ui.tab.task=bad;
      o.injected=api.ui.tab.task;
      var threw=null;
      try{api.setPage('task')}catch(e){threw=e.message}
      o.setPageThrew=threw;
      o.tabAfterSetPage=api.ui.tab.task;
      o.curViewKey=(function(){var v=api.curView();return v?v.key:null})();
      o.renderedChildren=main.children.length;
      o.renderedTextLen=tx(main).length;
      o.badAfterSetPage=badTokens(main);
      // 跨页往返（最贴近真实使用）
      api.setPage('home');
      api.ui.tab.task=bad;
      var rThrew=null;
      try{api.setPage('task')}catch(e){rThrew=e.message}
      o.roundTripThrew=rThrew;
      o.tabAfterRoundTrip=api.ui.tab.task;
      o.roundTripRendered=tx(main).length;
      o.roundTripBad=badTokens(main);
      o.vtabCount=$$('#ntPage .nt-vtab').length;
      o.onTabCount=$$('#ntPage .nt-vtab.on').length;
      o.onTabKey=(function(){var e=$('#ntPage .nt-vtab.on');return e?e.getAttribute('data-vtab'):null})();
      // 显式 refreshAll 路径
      api.ui.tab.task=bad;
      var fThrew=null;
      try{api.refreshAll()}catch(e){fThrew=e.message}
      o.refreshThrew=fThrew;
      o.vtabCountStale=$$('#ntPage .nt-vtab').length;
      o.onTabKeyStale=(function(){var e=$('#ntPage .nt-vtab.on');return e?e.getAttribute('data-vtab'):null})();
      o.bodyHtmlLen=(main.innerHTML||'').length;
      // 弹窗路径：openRecord('todayitem') 不得抛（dsList 兜底返回 []）
      var ot=null;
      try{api.openRecord('todayitem','nope-id')}catch(e){ot=e.message}
      o.openTodayitemThrew=ot;
      api.closeModal();
      R.stale.push(o);
    });
    api.setPage('task');
    api.ui.tab.task='tasks';api.refreshAll();
    R.restored=api.ui.tab.task;
    return R;
  }

  // ---------- 3) SCHEMA / 常量表清键 ----------
  function tableChecks(){
    var api=A(),b=B(),R={};
    R.schemaKeys=Object.keys(b.schema);
    R.hasTodayitem=R.schemaKeys.indexOf('todayitem')>=0;
    R.hasBug=R.schemaKeys.indexOf('bug')>=0;
    // dsList 对已删 ds 返回空数组（不抛错）
    var lt='ERR',lb='ERR';
    try{lt=api.dsList('todayitem')}catch(e){lt='THROW:'+e.message}
    try{lb=api.dsList('bug')}catch(e){lb='THROW:'+e.message}
    R.dsListTodayitem=lt;
    R.dsListBug=lb;
    R.dsFieldsTodayitem=(function(){try{return api.dsFields('todayitem').length}catch(e){return 'THROW:'+e.message}})();
    R.dsFieldsBug=(function(){try{return api.dsFields('bug').length}catch(e){return 'THROW:'+e.message}})();
    R.titleKeys=Object.keys(b.title);
    R.hasTitleTodayitem=b.title.todayitem!==undefined;
    R.hasTitleBug=b.title.bug!==undefined;
    R.dateFKeys=Object.keys(b.dateF);
    R.hasDateFTodayitem=b.dateF.todayitem!==undefined;
    R.hasDateFBug=b.dateF.bug!==undefined;
    R.sect2Keys=Object.keys(b.sect2);
    R.hasSect2Todayitem=b.sect2.todayitem!==undefined;
    R.hasSect2Bug=b.sect2.bug!==undefined;
    R.doneMapKeys=Object.keys(b.doneMap);
    R.hasDoneMapBug=b.doneMap.bug!==undefined;
    R.quickaddPhKeys=Object.keys(b.quickaddPh);
    R.hasQuickaddPhTodayitem=b.quickaddPh.todayitem!==undefined;
    R.hasQuickaddPhBug=b.quickaddPh.bug!==undefined;
    // 反向断言：不能误伤仍在用的键
    R.doneMapTaskAlive=!!b.doneMap.task;
    R.doneMapReleaseAlive=!!b.doneMap.release;
    R.titleTaskAlive=b.title.task==='title';
    R.dateFTaskAlive=b.dateF.task==='due';
    R.sect2TaskAlive=!!b.sect2.task;
    R.quickaddPhTaskAlive=!!b.quickaddPh.task;
    return R;
  }

  // ---------- 4) 源码零点引用（防白屏核心）+ STRUCT 白名单契约 ----------
  function sourceChecks(){
    var src=String(window.__qaSrc||''),b=B(),R={};
    R.srcLen=src.length;
    // 4a. 剥掉注释后再扫，避免说明性注释里的 data.today 造成假命中
    var code=src.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/^\s*\/\/.*$/gm,' ');
    R.todayHits=(code.match(/data\.today/g)||[]).length;
    R.bugsHits=(code.match(/data\.dev\.bugs/g)||[]).length;
    R.todayHitCtx=todayCtx(code,'data.today');
    R.bugsHitCtx=todayCtx(code,'data.dev.bugs');
    // 4b. migrateTodayBug 允许且仅允许它自己那几处（源读 + 两次置空）
    R.migrateTodayBugDecl=/function\s+migrateTodayBug\s*\(/.test(code);
    R.migrateCalls=migrateCtx(code).length;
    R.migrateCallSites=migrateCtx(code);
    // 4c. 其它两个已删数据集名不应再作为代码出现
    R.todayitemHits=(code.match(/todayitem/g)||[]).length;
    R.bugKeyHits=(code.match(/ds\s*===\s*'bug'/g)||[]).length;
    R.findTodayDecl=/function\s+findToday\s*\(/.test(code);
    R.memoToPlanDecl=/function\s+memoToPlan\s*\(/.test(code);
    R.memotoplanAct=(code.match(/data-act="memotoplan"/g)||[]).length;
    R.migrateTodayHit=/migrateTodayBug/g;
    R.migrateTodayHitCount=(code.match(/migrateTodayBug/g)||[]).length;
    R.quickOptsTodayitem=(code.match(/ds:'todayitem'/g)||[]).length;
    // 4d. STRUCT 白名单契约：两个键必须仍在
    R.structLists=b.struct.lists.slice();
    R.structDevKeys=b.struct.groups.dev.slice();
    R.structHasToday=b.struct.lists.indexOf('today')>=0;
    R.structHasBugs=b.struct.groups.dev.indexOf('bugs')>=0;
    // 反向断言：仍需要的白名单键不能被顺手删掉
    R.structHasMemo=b.struct.lists.indexOf('memo')>=0;
    R.structHasReleases=b.struct.groups.dev.indexOf('releases')>=0;
    R.structHasCollection=b.struct.groups.content.indexOf('collection')>=0;
    R.structHasBooks=b.struct.groups.content.indexOf('books')>=0;
    return R;
  }
  function todayCtx(code,needle){
    var out=[],i=0;
    while((i=code.indexOf(needle,i))>=0&&out.length<12){
      var ln=code.slice(0,i).split('\n').length;
      var ls=code.lastIndexOf('\n',i)+1,le=code.indexOf('\n',i);
      out.push(ln+': '+code.slice(ls,le<0?i+120:le).replace(/\s+/g,' ').trim().slice(0,120));
      i+=needle.length;
    }
    return out;
  }
  function migrateCtx(code){
    // 只数**调用点**：`migrateTodayBug();` 形式的独立语句；
    // `function migrateTodayBug(){` 是声明，不算挂载点。
    var out=[],needle='migrateTodayBug()';
    var re=/migrateTodayBug\(\)/g,m;
    while((m=re.exec(code))){
      var ls=code.lastIndexOf('\n',m.index)+1;
      var head=code.slice(ls,m.index).replace(/\s+/g,' ').trim();
      if(/^function$/.test(head))continue;            // 声明，跳过
      out.push({line:code.slice(0,m.index).split('\n').length,tail:code.slice(m.index,m.index+40).split('\n')[0]});
    }
    return out;
  }

  // ---------- 5) [已删] migrateTodayBug 整块已随 v26 铲平迁移包袱删除 ----------
  // （旧数据导入链路改为由 normalize 直接静默丢弃孤儿组 today/bugs/books，不再有迁移函数）

  // ---------- 6)【第八批】仪表盘「今日到期任务」视图 ----------
  // 该内容原是 **task 页侧区卡片**，2026-10-15 应需求「移到仪表盘」成为 home 的一个正式视图
  // （键 taskdue，type dueTask）。口径不变：due ≤ 今天 且 未完成；已完成 / 无截止日 / 未来到期 都不进。
  function homeCardChecks(){
    var api=A(),R={};
    var tasks=api.dsList('task');
    var snap=tasks.map(function(t){return {due:t.due,status:t.status,title:t.title}});
    var t=today();

    // 6a. 造数据：今天到期未完成 / 今天到期已完成 / 已逾期未完成 / 无 due / 未来
    var mk=function(due,status,title){return {id:api.uid(),title:title,priority:'P1',due:due,status:status,levelId:'',note:''}};
    api.data.dev.tasks=[
      mk(t,'进行中','AAA 今天到期未完成'),
      mk(t,'已完成','BBB 今天到期已完成'),
      mk(addDays(t,-3),'待开始','CCC 逾期未完成'),
      mk(addDays(t,-1),'已完成','DDD 逾期已完成'),
      mk('','待开始','EEE 无截止日'),
      mk(addDays(t,5),'待开始','FFF 未来到期')
    ];
    // ⚠️ 主区（不是侧区）：视图正文在 .page-primary 里，侧区已被本批清空（task 页不再有该卡片）
    api.setPage('home');api.ui.tab.home='taskdue';api.refreshAll();
    var main=$('#ntPage .page-primary');
    R.mainExists=!!main;
    R.mainSecCards=$$('#ntPage .page-primary .sec-card').length;
    R.mainTextLen=tx(main).length;
    R.mainBad=badTokens(main);
    // 【反向】task 页侧区已无「今日到期任务」卡（需求③：移走而非复制）
    api.setPage('task');api.refreshAll();
    var taskAside=$('#ntPage .page-aside');
    R.taskAsideExists=!!taskAside;
    R.taskAsideHasDueCard=tx(taskAside).indexOf('今日到期')>=0;
    api.setPage('home');api.ui.tab.home='taskdue';api.refreshAll();
    main=$('#ntPage .page-primary');
    var cardTitle=(function(){
      var hs=$$('#ntPage .page-primary .sec-card h3');
      for(var i=0;i<hs.length;i++){if(tx(hs[i]).indexOf('今日到期')>=0)return tx(hs[i])}
      return null})();
    R.cardTitle=cardTitle;
    R.cardText=tx(main);
    R.cardBad=badTokens(main);
    R.hasTodoWord=tx(main).indexOf('待办')>=0;
    // 视图内行 → 逐条读标题与 data-ds/data-id
    R.rows=$$('#ntPage .page-primary .sec-card .nt-li').map(function(e){
      return {ds:e.getAttribute('data-ds'),id:e.getAttribute('data-id'),text:tx(e)};
    });
    R.rowTitles=R.rows.map(function(x){return x.text});
    // 空态文案
    api.data.dev.tasks=[];
    api.refreshAll();
    var emptyMain=$('#ntPage .page-primary');
    R.emptyText=tx(emptyMain);
    R.emptyHasTodoWord=tx(emptyMain).indexOf('待办')>=0;
    R.emptyBad=badTokens(emptyMain);

    // 6b. 点击行能打开 task 记录弹窗
    api.data.dev.tasks=[
      mk(t,'进行中','ZZZ 待点开的任务'),
      mk(addDays(t,-2),'待开始','YYY 逾期待点开')
    ];
    api.refreshAll();
    R.rows2=$$('#ntPage .page-primary .sec-card .nt-li').map(function(e){
      return {ds:e.getAttribute('data-ds'),id:e.getAttribute('data-id'),text:tx(e)};
    });
    var target=$$('#ntPage .page-primary .sec-card .nt-li')[0];
    R.targetDs=target?target.getAttribute('data-ds'):null;
    // 【滴答二期】记录编辑器默认落在右栏详情面板 #detailPanel（套件窗口 1414px > 1080）；
    // 面板页脚收尾按钮＝「完成」(detaildone)，删除钮沿用 modaldel。
    var modal=$('#detailPanel');
    var clickThrew=null,dl=null;
    try{target.click()}catch(e){clickThrew=e.message}
    R.clickThrew=clickThrew;
    R.modalHasRecord=!!$('#detailPanel .dp-body');
    R.modalDs=(function(){
      var e=modal.querySelector('[data-fld],[data-ds]');
      return e?e.getAttribute('data-ds'):null})();
    R.modalFooterHtml=(function(){
      var f=$$('#detailPanel .dp-foot')[0];
      return f?f.innerHTML.slice(0,300):null})();
    R.modalFooterActs=$$('#detailPanel .dp-foot [data-act]').map(function(e){
      return e.getAttribute('data-act')});
    R.modalSaveBtn=(R.modalFooterActs||[]).indexOf('detaildone')>=0;
    R.modalText=tx(modal).slice(0,220);
    R.modalBad=badTokens(modal);
    R.modalHasTitle=R.modalText.indexOf('待点开')>=0;
    api.closeModal();

    // 6c. 还原
    tasks.forEach(function(x,i){x.due=snap[i].due;x.status=snap[i].status;x.title=snap[i].title});
    api.refreshAll();
    return R;
  }

  // ---------- 7) 设置页 / 仪表盘 / 快捷新增 文案清干净 ----------
  function wordingChecks(){
    var api=A(),R={};

    // 7a. 设置页「数据概览」表
    // 【v71·设置页左导航】设置页 3 视图 → 1 视图，概览表在「数据概览」这一格 → 先切格再看表。
    api.setPage('settings');api.ui.tab.settings='set';api.ui.setTab='over';api.refreshAll();
    var ov=tx($('#ntPage .page-primary'));
    R.settingsOvText=ov;
    R.settingsOvHasTodo=ov.indexOf('待办')>=0;
    R.settingsOvHasBug=ov.indexOf('缺陷')>=0;
    R.settingsOvHasMemo=ov.indexOf('快速备忘')>=0;
    R.settingsOvHasTask=ov.indexOf('任务')>=0;
    R.settingsOvHasLevel=ov.indexOf('关卡')>=0;
    R.settingsOvBad=badTokens($('#ntPage .page-primary'));

    // 7b. 仪表盘（命令条 + 「今日行动」视图 + 角色状态）
    // 【第八批】「今天要处理 / 快速备忘 / 摘要卡」三视图已删，锚点改到「今日行动」（acttoday）。
    api.setPage('home');api.ui.tab.home='acttoday';api.refreshAll();
    // 【2026-10-28 QA 修复】原口径取 tx($('#ntPage')) 全文 —— 工具栏的视图级筛选下拉（全部状态）里
    //   合法地含「待办/缺陷」等状态词，导致「仪表盘无待办」恒红（v61/v62/v63 备份上同样红＝旧红）。
    //   本断言的真实意图是「视图正文里没有旧的待办/缺陷列表」，故只扫正文 .sec-body（工具栏另存备查）。
    var home=tx($('#ntPage .page-primary .sec-body'));
    R.homeDueFull=tx($('#ntPage'));
    R.homeDueText=home;
    R.homeDueHasTodo=home.indexOf('待办')>=0;
    R.homeDueHasBug=home.indexOf('缺陷')>=0;
    R.commandStripOps=$$('#ntPage .dashboard-command-strip button').map(tx);
    R.commandStripDs=$$('#ntPage .dashboard-command-strip [data-ds]').map(function(e){return e.getAttribute('data-ds')});
    // 【反向】仪表盘三个已删视图的键不得再出现（todayHTML / memoHTML / summaryHTML 随之删除）
    var homeKeys=[];
    api.PAGES.forEach(function(p){if(p.id==='home')p.views.forEach(function(v){homeKeys.push(v.key)})});
    R.homeKeys=homeKeys;
    R.homeHasDeletedKeys=(homeKeys.indexOf('due')>=0)||(homeKeys.indexOf('memo')>=0)||(homeKeys.indexOf('sum')>=0);
    R.homeActHasTodoWord=tx($('#ntPage .page-primary')).indexOf('待办')>=0;
    // 【第十二批·2026-10-19】home/state（角色状态）视图已随功能整套删除 →
    //   原「角色状态无待办」取数路径不存在；改为守「state 视图不会复活」+ 三视图键序。
    R.homeHasStateKey=homeKeys.indexOf('state')>=0;
    // 【2026-10-21·仪表盘 5 视图】home 3→5：nearlv 已删，新增 本周行动/今日打卡/本周习惯。
    R.homeKeyOrder=homeKeys.join(',')==='acttoday,taskdue,weekact,todaycheck,weekhabit';
    R.homeHasNearKey=homeKeys.indexOf('nearlv')>=0;

    // 7c. 快速新增弹窗
    api.ui.modal={type:'quick'};api.refreshAll();
    var q=tx($('#modalRoot'));
    R.quickText=q;
    R.quickHasTodo=q.indexOf('待办')>=0;
    R.quickHasBug=q.indexOf('缺陷')>=0;
    R.quickCards=$$('#modalRoot .quick-card').map(function(e){
      return {ds:e.getAttribute('data-ds'),text:tx(e)};});
    R.quickDs=R.quickCards.map(function(x){return x.ds});
    R.quickBad=badTokens($('#modalRoot'));
    api.closeModal();

    // 7d.【第八批】快速备忘视图已删 → 全站不得再有 memodel / memotoplan 死入口，
    //     且仪表盘视图标签里不再出现「快速备忘」。
    R.memoActBtns=$$('#ntPage [data-act]').map(function(e){return e.getAttribute('data-act')});
    R.memoHasMemoToPlan=R.memoActBtns.indexOf('memotoplan')>=0;
    R.memoHasMemoDel=R.memoActBtns.indexOf('memodel')>=0;
    api.setPage('home');api.refreshAll();
    R.homeTabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.homeHasMemoTab=(R.homeTabLabels||[]).indexOf('快速备忘')>=0;

    // 7e. 反向断言：仪表盘正文仍渲染出内容（别把整块删空）
    // ⚠️ 不能数「列表行数」——今日行动为空时行数为 0（空态文案也是正常渲染），改数正文文本长度。
    R.memoBtnCount=tx($('#ntPage .page-primary')).length;
    return R;
  }

  // ---------- 8) 全站遍历（13 页 × 全部视图）+ task 四视图侧区 ----------
  function traverseAll(){
    var api=A(),main=$('#ntPage'),BAD=[],count=0,asideLog=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        try{
          api.ui.page=p.id;
          api.ui.tab[p.id]=v.key;
          api.refreshAll();
          count++;
          var hits=badTokens(main);
          if(hits.length)BAD.push({at:p.id+'/'+v.key,hits:hits});
          if(p.id==='task'){
            var aside=$('#ntPage .page-aside');
            asideLog.push({view:v.key,
              asideExists:!!aside,
              cards:$$('#ntPage .page-aside .sec-card').length,
              textLen:tx(aside).length,
              rows:$$('#ntPage .page-aside .sec-card .nt-li').length,
              bad:badTokens(aside)});
          }
        }catch(e){
          BAD.push({at:p.id+'/'+v.key,hits:['THROW:'+e.message],stack:(e.stack||'').split('\n').slice(0,4)});
        }
      });
    });
    return {checked:count,bad:BAD,taskAside:asideLog};
  }

  waitData(function(){
    window.__drop={
      viewChecks:viewChecks,
      staleTabChecks:staleTabChecks,
      tableChecks:tableChecks,
      sourceChecks:sourceChecks,
      homeCardChecks:homeCardChecks,
      wordingChecks:wordingChecks,
      traverseAll:traverseAll
    };
  });
})();