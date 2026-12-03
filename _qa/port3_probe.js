// _qa/port3_probe.js —— 第三批「进度条 / 被引文献 / 复盘三表 / noDue」功能探针
// ⚠️ 标量字段带 data-pf，tags 字段是 .nchip[data-key]（无 data-pf）；记录编辑器默认在 #detailPanel。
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
  function dispatchEnter(el){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    else if(document.createEvent){ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.keyCode=13;ev.key='Enter'}
    el.dispatchEvent(ev);
  }
  function goto(pid,vkey){
    var api=A();
    api.setPage(pid);api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }
  // 取某视图表格里某列的表头索引
  function colIndex(host,label){
    var ths=$$('.nt-tbl thead th',host);
    for(var i=0;i<ths.length;i++){if(tx(ths[i])===label)return i}
    return -1;
  }

  // ---------- ① 15 页 / 复盘页 3 视图 / 三表弹窗字段齐 ----------
  function pageChecks(){
    var api=A(),R={};
    R.pageCount=(api.PAGES||[]).length;
    var rp=null;(api.PAGES||[]).forEach(function(p){if(p.id==='report')rp=p});
    R.reportFound=!!rp;
    R.reportLabel=rp?rp.label:null;
    R.reportGroup=rp?rp.group:null;
    R.reportViews=rp?rp.views.map(function(v){return v.key}):[];
    var side=$('#ntTree');
    R.sideHasReport=!!(side&&side.querySelector('.nav-link[data-page="report"]'));
    R.sideLinkCount=side?side.querySelectorAll('.nav-link').length:0;
    // 三视图可达 + 表头（【第八批·第五回】番茄钟记录表已移至 focus 页 → 日报/月报留 report，pomo 走 focus/logs）
    R.views={};
    [['daily','日报'],['monthly','月报']].forEach(function(vk){
      var host=goto('report',vk[0]);
      R.views[vk[0]]={title:(host&&host.querySelector('h1'))?tx(host.querySelector('h1')):null,
        tableFound:!!(host&&host.querySelector('.nt-tbl')),
        head:host?$$('.nt-tbl thead th',host).map(tx):[],
        rows:host?$$('.nt-tbl tbody tr',host).length:0,
        bad:badTokens(host)};
    });
    R.views.pomo=(function(){
      var host=goto('focus','logs');
      return {title:(host&&host.querySelector('h1'))?tx(host.querySelector('h1')):null,
        tableFound:!!(host&&host.querySelector('.nt-tbl')),
        head:host?$$('.nt-tbl thead th',host).map(tx):[],
        rows:host?$$('.nt-tbl tbody tr',host).length:0,
        bad:badTokens(host)};
    })();
    return R;
  }
  function reportModalChecks(){
    var api=A(),R={};
    function fieldsOf(ds){
      var rec=api.dsList(ds)[0];if(!rec)return {err:'no rec '+ds};
      api.openRecord(ds,rec.id);
      var scope=$('#detailPanel');
      var pf=$$('[data-pf]',scope).map(function(e){return e.getAttribute('data-pf')});
      var pfu={};pf.forEach(function(k){pfu[k]=true});
      var chips=$$('.nchip[data-act="tagtoggle"]',scope).map(function(e){return e.getAttribute('data-key')});
      var bad=badTokens(scope);
      api.closeModal();
      return {pf:pf,pfu:pfu,chips:chips,bad:bad};
    }
    var d=fieldsOf('daily'),m=fieldsOf('monthly'),p=fieldsOf('pomodoro');
    R.daily={hasDate:!!(d.pfu&&d.pfu.date),hasSummary:!!(d.pfu&&d.pfu.summary),pf:d.pf,bad:d.bad};
    R.monthly={hasTitle:!!(m.pfu&&m.pfu.title),hasMonth:!!(m.pfu&&m.pfu.month),hasSummary:!!(m.pfu&&m.pfu.summary),pf:m.pf,bad:m.bad};
    var pOk=!!(p.pfu&&p.pfu.date&&p.pfu.minutes&&p.pfu.actionId);
    R.pomo={hasDate:!!(p.pfu&&p.pfu.date),hasMinutes:!!(p.pfu&&p.pfu.minutes),hasActionId:!!(p.pfu&&p.pfu.actionId),hasNote:!!(p.pfu&&p.pfu.note),pf:p.pf,bad:p.bad};
    // 番茄钟 actionId 显示的是行动名（LABELERS 生效）
    var rec=api.dsList('pomodoro')[0];
    if(rec&&rec.actionId){
      api.openRecord('pomodoro',rec.id);
      var scope=$('#detailPanel'),sel=null;
      $$('select[data-pf]',scope).forEach(function(x){if(x.getAttribute('data-pf')==='actionId')sel=x});
      R.pomoSelText=sel?sel.options[sel.selectedIndex].textContent:null;
      R.pomoActionName=api.foreignName?api.foreignName('actionId',rec.actionId):null;
      api.closeModal();
    }
    return R;
  }

  // ---------- ② 进度条：level/list 与 task/tasks 行内 .nt-bar ----------
  function barChecks(){
    var api=A(),R={};
    var lv=api.dsList('level')[0];
    R.levelPct=api.levelStats(lv.id).pct;
    var host=goto('level','list');
    var ci=colIndex(host,'进度');
    R.levelProgressColIdx=ci;
    R.levelBarCount=host?host.querySelectorAll('.nt-bar').length:0;
    if(ci>=0){
      var row0=$$('.nt-tbl tbody tr',host)[0];
      var cell=row0?row0.children[ci]:null;
      R.levelCellText=cell?tx(cell):null;
      var bar=cell?cell.querySelector('.nt-bar i'):null;
      R.levelBarWidth=bar?bar.getAttribute('style'):null;
      R.levelBarPctInText=!!(R.levelCellText&&R.levelCellText.indexOf(R.levelPct+'%')>=0);
    }
    // task/tasks：行动进度
    var t1=api.dsList('task')[0];                       // 种子第一条挂 2 个行动（1 完成）
    var acts=api.dsList('action').filter(function(a){return a.taskId===t1.id});
    R.taskActionCount=acts.length;
    // 【行动状态合并·2026-10-13】期望值口径与产品一致：完成态 = status==='已完成'（done 布尔已删）
    var done=acts.filter(function(a){return a.status==='已完成'}).length;
    R.taskExpectPct=acts.length?Math.round(done/acts.length*100):0;
    var host2=goto('task','tasks');
    var ci2=colIndex(host2,'行动进度');
    R.taskProgressColIdx=ci2;
    if(ci2>=0){
      var rows=$$('.nt-tbl tbody tr',host2);
      var row=null;
      rows.forEach(function(r){if(!row&&tx(r).indexOf(t1.title)>=0)row=r});
      var cell=row?row.children[ci2]:null;
      R.taskCellText=cell?tx(cell):null;
      R.taskCellHasBar=!!(cell&&cell.querySelector('.nt-bar'));
      var bar2=cell?cell.querySelector('.nt-bar i'):null;
      R.taskBarWidth=bar2?bar2.getAttribute('style'):null;
      R.taskCellShowsFraction=!!(R.taskCellText&&R.taskCellText.indexOf(done+' / '+acts.length)>=0);
    }
    // 无子项 → — 占位：临时插一条无行动的任务
    var tmpId=api.uid();
    api.dsList('task').push({id:tmpId,title:'__port3_noaction__',status:'待开始',priority:'P2',due:''});
    api.refreshAll();
    var host3=goto('task','tasks'),ci3=colIndex(host3,'行动进度');
    var row3=null;
    $$('.nt-tbl tbody tr',host3).forEach(function(r){if(!row3&&tx(r).indexOf('__port3_noaction__')>=0)row3=r});
    var cell3=(row3&&ci3>=0)?row3.children[ci3]:null;
    R.emptyCellText=cell3?tx(cell3):null;
    R.emptyCellHasBar=!!(cell3&&cell3.querySelector('.nt-bar'));
    // 还原
    var arr=api.dsList('task');
    for(var i=arr.length-1;i>=0;i--){if(arr[i].id===tmpId)arr.splice(i,1)}
    api.refreshAll();
    R.emptyRestored=(api.dsList('task').length===3);
    return R;
  }

  // ---------- ③ 被引文献自反边：A.refIds 含 B → B 弹窗列出 A ----------
  function refChecks(){
    var api=A(),R={};
    var cols=api.dsList('collection');
    var a=cols[0],b=cols[1];
    if(!a||!b)return {err:'need 2 collection recs'};
    var orig=a.refIds;
    a.refIds=[b.id];
    var hits=api.backlinksOf('collection',b.id),grp=null;
    hits.forEach(function(g){if(g.ds==='collection'&&g.label==='被引文献')grp=g});
    R.backlinkFound=!!grp;
    R.rows=grp?(grp.rows||[]).length:0;
    R.hasA=!!(grp&&(grp.rows||[]).some(function(r){return r.id===a.id}));
    api.openRecord('collection',b.id);
    var scope=$('#detailPanel'),t=tx(scope);
    R.domHasLabel=t.indexOf('被引文献')>=0;
    R.domHasATitle=t.indexOf(a.name)>=0;
    R.modalBad=badTokens(scope);
    api.closeModal();
    // chip 为名称（表格列渲染走 fkName → refIds → collectionName）
    var host=goto('library','all');
    R.libraryBad=badTokens(host);
    a.refIds=orig;api.refreshAll();
    R.restored=JSON.stringify(a.refIds)===JSON.stringify(orig===undefined?[]:orig)||a.refIds===orig;
    R.restoredExact=(a.refIds===orig);
    return R;
  }

  // ---------- ④ 行动↔日报、任务/结局↔月报、行动→番茄钟（双向） ----------
  // ⚠️ 方向铁律：子持外键 → 反链边只登记在**被指向的一方**（父看子）。
  //    故本轮「双向」= ①子记录弹窗里能看到指向父的 tags 字段；②父记录弹窗的反链区能看到子记录。
  function reportLinkChecks(){
    var api=A(),R={};
    var act=api.dsList('action')[0],dy=api.dsList('daily')[0];
    var tk=api.dsList('task')[0],en=api.dsList('ending')[0],mo=api.dsList('monthly')[0];
    var pomo=api.dsList('pomodoro')[0];
    R.seed={act:!!act,dy:!!dy,tk:!!tk,en:!!en,mo:!!mo,pomo:!!pomo};
    function grpOf(ds,id,pred){var g=null;api.backlinksOf(ds,id).forEach(function(x){if(pred(x))g=x});return g}
    // (a) 父侧反链
    var g1=grpOf('daily',dy.id,function(g){return g.ds==='action'});
    R.dailyHasAction=!!g1;R.dailyHasAct=!!(g1&&(g1.rows||[]).some(function(r){return r.id===act.id}));
    var g2=grpOf('monthly',mo.id,function(g){return g.ds==='task'});
    R.monthlyHasTask=!!g2;R.monthlyHasTk=!!(g2&&(g2.rows||[]).some(function(r){return r.id===tk.id}));
    var g3=grpOf('monthly',mo.id,function(g){return g.ds==='ending'});
    R.monthlyHasEnding=!!g3;R.monthlyHasEn=!!(g3&&(g3.rows||[]).some(function(r){return r.id===en.id}));
    var g4=grpOf('action',act.id,function(g){return g.ds==='pomodoro'});
    R.actionHasPomo=!!g4;R.actionPomoRows=g4?(g4.rows||[]).length:0;
    R.monthlyChildLabels=api.backlinksOf('monthly',mo.id).map(function(g){return g.label});
    // (b) 子侧弹窗的 tags 字段（指向父）
    function modalChips(ds,id){
      api.openRecord(ds,id);
      var sc=$('#detailPanel');
      var chips=$$('.nchip[data-act="tagtoggle"]',sc).map(function(e){return e.getAttribute('data-key')});
      var sels=$$('select[data-pf]',sc).map(function(e){return e.getAttribute('data-pf')});
      var t=tx(sc),bad=badTokens(sc);
      api.closeModal();
      return {chips:chips,sels:sels,text:t,bad:bad};
    }
    var mA=modalChips('action',act.id);
    // 【第九批·第一回·2026-10-16】dailyIds 由 tags 芯片改 select 下拉（与所属任务同型）：
    //   芯片列表不应再有 dailyIds；应有 select[data-pf="dailyIds"] 下拉且文本含「关联日报」。
    R.actionModalDailySel=(mA.sels||[]).indexOf('dailyIds')>=0&&mA.text.indexOf('关联日报')>=0;
    R.actionModalNoDailyChip=(mA.chips||[]).indexOf('dailyIds')<0;
    R.actionModalBad=mA.bad;
    var mT=modalChips('task',tk.id);
    R.taskModalHasMonthlyTag=(mT.chips||[]).indexOf('monthlyIds')>=0&&mT.text.indexOf('关联月报')>=0&&mT.text.indexOf(mo.title)>=0;
    R.taskModalBad=mT.bad;
    var mE=modalChips('ending',en.id);
    R.endingModalHasMonthlyTag=(mE.chips||[]).indexOf('monthlyIds')>=0&&mE.text.indexOf('月报')>=0;
    R.endingModalBad=mE.bad;
    return R;
  }

  // ---------- ⑤ action 弹窗派生区 + 行内专注 chip ----------
  function actionRollupChecks(){
    var api=A(),R={};
    var act=api.dsList('action')[0];
    var m=0;api.dsList('pomodoro').forEach(function(p){if(p.actionId===act.id)m+=Number(p.minutes||0)});
    R.expectMinutes=m;
    R.expectCount=api.dsList('pomodoro').filter(function(p){return p.actionId===act.id}).length;
    api.openRecord('action',act.id);
    var sc=$('#detailPanel'),t=tx(sc);
    R.modalHasPomoRow=t.indexOf('番茄钟')>=0;
    R.modalHasMinutes=t.indexOf('专注时长')>=0&&t.indexOf(m+' 分钟')>=0;
    R.modalHasCount=t.indexOf(R.expectCount+' 个')>=0;
    R.modalBad=badTokens(sc);
    api.closeModal();
    // 行内 chip：group 视图（actions）里 childMetaHTML 的「专注 N 分钟」
    var host=goto('action','actions');
    R.viewHasFocusChip=!!(host&&tx(host).indexOf('专注 '+m+' 分钟')>=0);
    R.viewBad=badTokens(host);
    return R;
  }

  // ---------- ⑥ noDue：记录类日期列不标红；task.due 逾期仍红 ----------
  function noDueChecks(){
    var api=A(),R={};
    function cellsOf(pid,vkey){
      var host=goto(pid,vkey);
      return {host:host,red:(host?host.querySelectorAll('.nt-tbl .pill.red').length:0),
              pill:(host?host.querySelectorAll('.nt-tbl .pill').length:0)};
    }
    var dy=cellsOf('report','daily');
    R.dailyRed=dy.red;R.dailyPill=dy.pill;
    var kn=cellsOf('knowledge','notes');
    R.noteRed=kn.red;R.notePill=kn.pill;
    // 负向：task.due 有逾期种子（tk1.due = 今天 → blue 而非 red；tk3.due 空）
    //   直接构造一条逾期任务验证「截止类仍标红」
    var tmpId=api.uid();
    api.dsList('task').push({id:tmpId,title:'__port3_overdue__',status:'待开始',priority:'P2',due:'2000-01-01'});
    api.refreshAll();
    var host=goto('task','tasks');
    var overdueRed=host?host.querySelectorAll('.nt-tbl .pill.red').length:0;
    R.overdueRedCount=overdueRed;
    R.overdueStillRed=overdueRed>0;
    // 还原
    var arr=api.dsList('task');
    for(var i=arr.length-1;i>=0;i--){if(arr[i].id===tmpId)arr.splice(i,1)}
    api.refreshAll();
    R.restored=(api.dsList('task').length===3);
    // noDue 断言（日报列本身）
    R.dailyNotRed=(R.dailyRed===0);
    R.noteNotRed=(R.noteRed===0);
    R.dailyStillRendersDate=(R.dailyPill>0);
    return R;
  }

  // ---------- ⑥b dueClass 字符串 key 兼容（行动行内逾期徽标必须标红）----------
  // 【第四轮修复】childMetaHTML 传字符串 'dueDate'，原 dueClass 直接读 r[f.key] → 恒空 → 从不标红。
  // 这里造一条**真正逾期**的行动，在 group 视图（走 childMetaHTML）里验证确实渲染出 pill red。
  function dueClassChipCheck(){
    var api=A(),R={};
    var tk=api.dsList('task')[0];
    var tmpId=api.uid();
    api.dsList('action').push({id:tmpId,name:'__port3_overdue_action__',taskId:tk?tk.id:'',
      status:'待办',priority:'P2',dueDate:'2000-01-01',startDate:'',completedAt:'',note:''});
    api.refreshAll();
    var host=goto('action','actions');
    // 找到含该行动名的那一行（group 视图用 .nt-row / 通用行结构）
    var row=null;
    var nodes=$$('#ntPage div, #ntPage tr',host);
    nodes.forEach(function(n){
      if(row)return;
      var t=tx(n);
      if(t.indexOf('__port3_overdue_action__')>=0&&n.querySelectorAll('.nt-chip').length)R.rowText=t;
    });
    // ⚠️ chipHTML 的结构是 <span class="nt-chip"><span class="pill red">…</span></span>
    //    → 'pill red' 在内层 span 上，不在 .nt-chip 上。按 .pill 取。
    var pills=$$('#ntPage .pill',host);
    var redChips=[];
    pills.forEach(function(c){if(c.classList.contains('red'))redChips.push(tx(c))});
    R.redChips=redChips;
    R.pillCount=pills.length;
    R.hasRed=redChips.length>0;
    R.hasOverdueText=redChips.some(function(x){return x.indexOf('逾期')>=0});
    R.hasClockIcon=!!(host&&host.querySelector('.nt-chip .pill.red .ic'));
    R.pageBad=badTokens(host);
    // 还原
    var arr=api.dsList('action');
    for(var i=arr.length-1;i>=0;i--){if(arr[i].id===tmpId)arr.splice(i,1)}
    api.refreshAll();
    R.restored=(api.dsList('action').length===2);
    return R;
  }

  // ---------- ⑦ 遍历 + 各 ds 弹窗 ----------
  function traverseAll(){
    var api=A(),R={pages:0,views:0,bad:[]};
    (api.PAGES||[]).forEach(function(p){
      R.pages++;
      p.views.forEach(function(v){
        R.views++;
        try{api.setPage(p.id);api.ui.tab[p.id]=v.key;api.refreshAll()}catch(e){R.bad.push(p.id+'/'+v.key+':threw:'+e.message)}
        var b=badTokens($('#ntPage')||document.body);
        if(b.length)R.bad.push(p.id+'/'+v.key+':'+b.join(','));
      });
    });
    R.dirty=R.bad.length;
    return R;
  }
  function modalSweep(){
    var api=A(),R={ds:[],bad:[]};
    ((window.__qaApi2&&window.__qaApi2.schemaKeys)||[]).forEach(function(ds){
      var rec=null;
      try{rec=api.dsList(ds)[0]}catch(e){}
      if(!rec){R.ds.push(ds+':empty');return}
      try{
        api.openRecord(ds,rec.id);
        var b=badTokens($('#detailPanel'));
        if(b.length)R.bad.push(ds+':'+b.join(','));
        api.closeModal();R.ds.push(ds+':ok');
      }catch(e){R.bad.push(ds+':threw:'+e.message)}
    });
    R.dirty=R.bad.length;
    return R;
  }

  window.__port3probe={
    pageChecks:pageChecks,reportModalChecks:reportModalChecks,barChecks:barChecks,
    refChecks:refChecks,reportLinkChecks:reportLinkChecks,actionRollupChecks:actionRollupChecks,
    noDueChecks:noDueChecks,dueClassChipCheck:dueClassChipCheck,
    traverseAll:traverseAll,modalSweep:modalSweep
  };
})();
