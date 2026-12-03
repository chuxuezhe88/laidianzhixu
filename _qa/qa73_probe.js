// _qa/qa73_probe.js —— 【v73·记账·独立终验】探针（在页面上下文里跑）
// 与工程师的 v73_probe.js **刻意分开**：本探针只量事实、不下结论（断言全在 qa73.js），
// 且每条判据都独立于 v73.js 的写法，用来交叉证伪。
// 段：
//   money    —— 页面内的 parseCents / fmtCents（与 qa73_money.js 的 Node 提取互为对照）
//   flow3    —— 3 天 × 2 笔的分组 / 组头 / 月合计 / 排序 / 转账排除 / 空态 / 翻月
//   balance2 —— 期初 → 支出 → 删除 → 转账守恒 → 跨账本
//   accept   —— 墓碑 / 概览 4 行 / 导出 JSON / SYNC 登记 / clearSample
//   fab2     —— 4 视图 + 20 页零命中 + 命中测试 + 面板遮挡 + bottom + 44px + z 链
//   narrow   —— 窄屏：FAB 可点、新建 / 改金额 / 删流水、账户与账本只读、删除确认分叉
//   sidebar  —— 生活组在末位 / 既有页序 / 三处守恒
//   guard    —— 保存钮三态 + billSubmit 直调的金额校验（绕过 DOM disabled）
(function(){
  'use strict';
  function A(){return window.__api}
  function J(x){return JSON.stringify(x)}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return el?String(el.textContent||''):''}

  // 快照：数组存**副本**，否则后续 push 会改到快照本身（v73_probe 踩过）
  function save(){
    // v72 上没有 billing（setdump 段会跑在冻结的 v72 源码上）→ 用空壳兜住，别让快照炸掉
    var b=A().data.billing||{ledgers:[],accounts:[],categories:[],entries:[]};
    var u=A().ui;
    return {ledgers:b.ledgers.slice(),accounts:b.accounts.slice(),
      categories:b.categories.slice(),entries:b.entries.slice(),
      bm:u.bm,page:u.page,tab:u.tab.billing,vf:u.vfilter?J(u.vfilter):null,
      modal:u.modal,sel:u.sel,detail:u.detail};
  }
  function restore(s){
    var a=A(),u=a.ui;
    var b=a.data.billing;
    if(!b){try{a.setPage(s.page||'home');a.refreshAll()}catch(e){}return}
    b.ledgers=s.ledgers;b.accounts=s.accounts;b.categories=s.categories;b.entries=s.entries;
    u.bm=s.bm;u.modal=s.modal;u.sel=s.sel;u.detail=s.detail;
    try{u.tab.billing=s.tab}catch(e){}
    try{u.vfilter=s.vf?JSON.parse(s.vf):{}}catch(e2){u.vfilter={}}
    try{a.setPage(s.page||'billing');a.refreshAll()}catch(e3){}
  }
  function go(v){var a=A();try{a.setPage('billing');a.ui.tab.billing=v;a.refreshAll()}catch(e){}}
  function grab(t,label){
    var m=String(t==null?'':t).match(new RegExp(label+'\\s*([\\d,]+\\.\\d{2})'));
    return m?m[1]:null;
  }
  // 组头（非页头）与页头分开：页头是含 data-act="bmprev" 的那条 .gline
  function flowParts(){
    var head=null,groups=[];
    $$('#ntPage .gline').forEach(function(el){
      if(el.querySelector('[data-act="bmprev"]'))head=el;else groups.push(el);
    });
    var gs=groups.map(function(el){
      var sib=el.nextElementSibling;
      return {
        text:tx(el),
        nextClass:sib?String(sib.className):'',
        ids:sib?$$('.nt-li[data-ds="entry"]',sib).map(function(x){return x.getAttribute('data-id')}):[]
      };
    });
    return {headText:tx(head),groups:gs};
  }

  // ========================================================================
  // money：页面内的金额换算（同一份代码，另一处执行）
  // ========================================================================
  function money(){
    var api=A(),R={};
    R.parse={};
    ['17.68','17.6','17.','0.10','0.29','0.57','1.13','-17.68','\u00a51,768.00','','0','   7   ',
      '1.005','1e3','12..5','.5','abc','1.2.3','--1','+5','1 2','12.345']
      .forEach(function(k){R.parse[k]=api.parseCents(k)});
    R.fmt=[api.fmtCents(1768),api.fmtCents(100),api.fmtCents(0),api.fmtCents(-1768),
      api.fmtCents(123456789),api.fmtCents(''),api.fmtCents(null),api.fmtCents(5),api.fmtCents(-5)];
    R.sum=(function(){
      var c=api.parseCents('0.01'),s=0;
      for(var i=0;i<100;i++)s+=c;
      return {cents:s,text:api.fmtCents(s)};
    })();
    R.addTwo=(function(){
      var s=api.parseCents('0.10')+api.parseCents('0.20');
      return {cents:s,text:api.fmtCents(s),naive:String(0.1+0.2)};
    })();
    return R;
  }

  // ========================================================================
  // flow3：3 天 × 2 笔（1 收 1 支）+ 1 笔转账
  // ========================================================================
  function flow3(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var led=b.ledgers[0].id,acc=b.accounts[0].id,acc2=b.accounts[1].id;
      var cOut=(b.categories.filter(function(c){return c.dir==='out'})[0]||{}).id;
      var cIn=(b.categories.filter(function(c){return c.dir==='in'})[0]||{}).id;
      function mk(id,date,time,dir,amount,to){
        return {id:id,date:date,time:time,dir:dir,amount:amount,
          categoryId:(dir==='move'?'':(dir==='in'?cIn:cOut)),accountId:acc,
          toAccountId:(to||''),ledgerId:led,note:'',src:'手动',updatedAt:1,deletedAt:''};
      }
      b.entries=[
        mk('q1','2026-03-15','09:00','in',2500),
        mk('q2','2026-03-15','18:00','out',1000),
        mk('q3','2026-03-14','08:00','in',300),
        mk('q4','2026-03-14','20:00','out',450),
        mk('q5','2026-03-13','07:00','in',100),
        mk('q6','2026-03-13','21:00','out',50),
        mk('q7','2026-03-15','12:00','move',9999,acc2)];
      api.ui.bm='2026-03';
      go('flow');
      var fp=flowParts();
      R.headText=fp.headText;
      R.headOut=grab(fp.headText,'支');
      R.headIn=grab(fp.headText,'收');
      R.groupCount=fp.groups.length;
      R.groupTexts=fp.groups.map(function(g){return g.text});
      R.groupOuts=fp.groups.map(function(g){return grab(g.text,'支')});
      R.groupIns=fp.groups.map(function(g){return grab(g.text,'收')});
      R.groupIds=fp.groups.map(function(g){return g.ids});
      R.groupNextClass=fp.groups.map(function(g){return g.nextClass});
      // 新录入的一笔必须落在「今天」那一组（今天 = 2026-03-15）
      api.billNewOpen();
      var inp=$('#modalRoot input[data-bf="amount"]');
      if(inp){
        inp.value='5';
        inp.dispatchEvent(new Event('input',{bubbles:true}));
        api.billSubmit();
      }
      var fp2=flowParts();
      R.afterNewGroup0=fp2.groups.length?fp2.groups[0].ids.length:0;
      R.afterNewGroup1=fp2.groups.length>1?fp2.groups[1].ids.length:0;
      R.afterNewHeadOut=grab(fp2.headText,'支');
      // 筛到 0 条：只剩支出，却筛「收入」→ 必须走 emptyText 的筛选文案
      b.entries=[mk('q2','2026-03-15','18:00','out',1000)];
      api.ui.vfilter['billing/flow']={dir:'in'};
      go('flow');
      R.emptyFiltered=tx($('#ntPage'));
      api.ui.vfilter['billing/flow']=null;
      // 真·空数据（无筛选）→ 另一套文案
      b.entries=[];
      go('flow');
      R.emptyPlain=tx($('#ntPage'));
      // 观察项（不设判据）：搜索到 0 条时的文案是哪一套
      b.entries=[mk('q1','2026-03-15','09:00','in',2500)];
      go('flow');                       // ⚠️ setPage 会清空 ui.search，必须在 go() 之后再设
      api.ui.search='zzzz';api.refreshAll();
      R.emptySearch=tx($('#ntPage'));
      api.ui.search='';
      // 翻月跨年：12 月 +1 → 次年 1 月；1 月 −1 → 上年 12 月
      api.ui.bm='2025-12';api.billMonthShift(1);R.shiftCross=api.ui.bm;
      api.ui.bm='2026-01';api.billMonthShift(-1);R.shiftCrossBack=api.ui.bm;
      api.ui.bm='2026-12';api.billMonthShift(1);R.shiftCross2=api.ui.bm;
      var seq=[];
      api.ui.bm='2026-01';
      for(var i=0;i<18;i++){api.billMonthShift(1);seq.push(api.ui.bm)}
      R.shiftSeq=seq;
      R.shiftBad=seq.filter(function(m){return !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)});
      api.ui.bm='2026-01';
      b.entries=[mk('q1','2026-01-05','09:00','in',2500)];
      go('flow');
      R.headJan=tx($('#ntPage .gline'));
      api.ui.bm='2026-03';
    }finally{restore(sn)}
    return R;
  }

  // ========================================================================
  // balance2：期初 / 支出 / 删除回滚 / 转账守恒 / 跨账本
  // ========================================================================
  function balance2(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var led=b.ledgers[0].id;
      var cOut=(b.categories.filter(function(c){return c.dir==='out'})[0]||{}).id;
      var cIn=(b.categories.filter(function(c){return c.dir==='in'})[0]||{}).id;
      b.accounts.push({id:'qa-acc1',name:'QA卡A',tail:'1111',kind:'储蓄卡',opening:100000,note:'',updatedAt:1,deletedAt:''});
      b.accounts.push({id:'qa-acc2',name:'QA卡B',tail:'2222',kind:'储蓄卡',opening:0,note:'',updatedAt:1,deletedAt:''});
      R.open1=api.acctBalance('qa-acc1');
      R.open1Text=api.fmtCents(R.open1);
      var e1={id:'qa-out',date:'2026-03-15',time:'10:00',dir:'out',amount:1768,categoryId:cOut,
        accountId:'qa-acc1',toAccountId:'',ledgerId:led,note:'',src:'手动',updatedAt:1,deletedAt:''};
      b.entries.push(e1);
      R.afterOut=api.acctBalance('qa-acc1');
      R.afterOutText=api.fmtCents(R.afterOut);
      e1.deletedAt=1234567890123;               // 墓碑（等价于 delRec，避开 confirm）
      R.afterDel=api.acctBalance('qa-acc1');
      R.afterDelText=api.fmtCents(R.afterDel);
      R.delRestored=(R.afterDel===R.open1);
      // 转账 100.00：A −10000 / B +10000 / 两者之和不变
      var sumBefore=api.acctBalance('qa-acc1')+api.acctBalance('qa-acc2');
      b.entries.push({id:'qa-move',date:'2026-03-15',time:'11:00',dir:'move',amount:10000,categoryId:'',
        accountId:'qa-acc1',toAccountId:'qa-acc2',ledgerId:led,note:'',src:'手动',updatedAt:1,deletedAt:''});
      var a1=api.acctBalance('qa-acc1'),a2=api.acctBalance('qa-acc2');
      R.move={a1:a1,a2:a2,sum:a1+a2,sumBefore:sumBefore,a1Text:api.fmtCents(a1),a2Text:api.fmtCents(a2)};
      R.moveDelta=sumBefore-a1;
      R.moveConserved=((a1+a2)===sumBefore);
      // 跨账本：第二个账本里记一笔收入 50.00 → 同一账户余额同样 +5000
      b.ledgers.push({id:'qa-led2',name:'部门账本',icon:'page',order:2,updatedAt:1,deletedAt:''});
      var beforeCross=api.acctBalance('qa-acc1');
      b.entries.push({id:'qa-in2',date:'2026-03-15',time:'12:00',dir:'in',amount:5000,categoryId:cIn,
        accountId:'qa-acc1',toAccountId:'',ledgerId:'qa-led2',note:'',src:'手动',updatedAt:1,deletedAt:''});
      R.cross={before:beforeCross,after:api.acctBalance('qa-acc1'),
        delta:api.acctBalance('qa-acc1')-beforeCross,afterText:api.fmtCents(api.acctBalance('qa-acc1'))};
      // 余额不能跟月游标 / 列表筛选走
      api.ui.bm='1999-01';
      R.afterBm=api.acctBalance('qa-acc1');
      var rows=api.rowsOf(api.pageOf('billing').views[0]);
      R.rowsInBm1999=rows.length;
      R.balanceIgnoresFilter=(R.afterBm===R.cross.after);
      api.ui.bm='2026-03';
      // 渲染层读的是同一个派生值
      go('accounts');
      R.accountViewText=tx($('#ntPage'));
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // accept：墓碑 / 概览 / 导出 / SYNC / clearSample
  // ========================================================================
  function accept(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      // —— 墓碑：删一条流水 ——
      var target=b.entries[0];
      R.tombTarget=target?target.id:null;
      R.monthOutBefore=api.monthTotals(api.liveList('entry')).out;
      R.tombAmt=target?target.amount:null;
      var realConfirm=window.confirm,calls=0;
      window.confirm=function(){calls++;return true};
      var ret=false;
      try{ret=api.delRec('entry',R.tombTarget)}finally{window.confirm=realConfirm}
      R.delRet=ret;
      R.delConfirmCallsWide=calls;
      // 反向：宽屏删**其它数据集**仍必须弹确认（既有行为一字未改）
      var calls2=0;
      window.confirm=function(){calls2++;return false};
      var accRet=false;
      try{accRet=api.delRec('account',(b.accounts[0]||{}).id)}finally{window.confirm=realConfirm}
      R.wideAccountConfirm={calls:calls2,ret:accRet};
      R.tombDeletedAt=(api.findById(b.entries,R.tombTarget)||{}).deletedAt;
      R.tombStillInArray=!!api.findById(b.entries,R.tombTarget);
      R.liveHasIt=api.liveList('entry').some(function(x){return x.id===R.tombTarget});
      go('flow');
      R.flowHasIt=tx($('#ntPage')).indexOf(R.tombTarget)>=0;
      // 详情面板 / 统计也必须看不到（B-09 判据①「所有列表/详情/统计都看不到」）
      R.liveRecNull=(api.liveRec('entry',R.tombTarget)==null);
      R.monthOutAfter=api.monthTotals(api.liveList('entry')).out;
      go('stats');
      R.statsText=tx($('#ntPage'));
      R.statsHasAmt=api.fmtCents(R.tombAmt)?hasAmt(R.statsText,api.fmtCents(R.tombAmt)):false;
      function hasAmt(t,v){return String(t).indexOf(v)>=0}
      // —— 导出：与 exportJSON 同一个表达式（jsonPanelBodyHTML 里就是它渲染出来的）——
      R.exportText=(function(){
        var h=api.jsonPanelBodyHTML('out');
        var m=String(h).match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/);
        if(!m)return null;
        return m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
          .replace(/&#39;/g,"'").replace(/&amp;/g,'&');
      })();
      var doc=null;
      try{doc=JSON.parse(R.exportText)}catch(e){R.exportParseErr=e.message}
      R.exportParseOk=!!doc;
      if(doc){
        R.exportKeys=Object.keys(doc.billing||{}).sort();
        R.exportAccountKeys=(doc.billing.accounts[0]?Object.keys(doc.billing.accounts[0]).sort():[]);
        R.exportBalanceKeys=Object.keys(doc.billing.accounts[0]||{}).filter(function(k){
          return /^(balance|total|sum|amount)$/i.test(k)||/balance|余额|合计/i.test(k);
        });
        R.exportTomb=(doc.billing.entries.filter(function(x){return x.id===R.tombTarget})[0]||{}).deletedAt;
        R.exportEntryCount=doc.billing.entries.length;
        R.exportTopKeys=Object.keys(doc).sort();
      }
      // —— 概览 4 行 ——
      var ov=api.setOverHTML();
      R.overviewText=ov;
      R.overviewRows=(function(){
        var out={};
        ['账本','账户','分类','流水'].forEach(function(k){
          var m=String(ov).match(new RegExp('<td>'+k+'</td><td[^>]*>(\\d+)</td>'));
          out[k]=m?Number(m[1]):null;
        });
        return out;
      })();
      R.actualLen={账本:b.ledgers.length,账户:b.accounts.length,分类:b.categories.length,流水:b.entries.length};
      // —— 云同步分型 4 条 ——
      R.syncTypes={},R.syncMap={};
      ['billing/ledgers','billing/accounts','billing/categories','billing/entries'].forEach(function(k){
        R.syncTypes[k]=(api.SYNC_TYPES||{})[k]||null;
        R.syncMap[k]=(api.SYNC_DSMAP||{})[k]||null;
      });
      R.syncTypeCount=Object.keys(api.SYNC_TYPES||{}).filter(function(k){return k.indexOf('billing/')===0}).length;
      R.syncMapCount=Object.keys(api.SYNC_DSMAP||{}).filter(function(k){return k.indexOf('billing/')===0}).length;
      // —— clearSample：内建分类 / 默认账本不能被清掉 ——
      var realC=window.confirm;
      window.confirm=function(){return true};
      try{api.clearSample()}finally{window.confirm=realC}
      var nb=api.data.billing;
      R.afterClear={l:nb.ledgers.length,a:nb.accounts.length,c:nb.categories.length,e:nb.entries.length};
      R.afterClearLedgerName=(nb.ledgers[0]||{}).name||'';
      R.afterClearSeeded=nb.categories.filter(function(x){return Number(x.seeded)===1}).length;
      R.afterClearOutCats=nb.categories.filter(function(x){return x.dir==='out'}).length;
      R.afterClearInCats=nb.categories.filter(function(x){return x.dir==='in'}).length;
      // 清空后还能记一笔（模块未被打残）
      R.afterClearUsable=(function(){
        api.billNewOpen();
        var inp=$('#modalRoot input[data-bf="amount"]');
        if(!inp)return 'NO_INPUT';
        inp.value='1.00';inp.dispatchEvent(new Event('input',{bubbles:true}));
        var ret=api.billSubmit();
        return {ret:ret,count:api.data.billing.entries.length,
          cents:(api.data.billing.entries[0]||{}).amount};
      })();
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // fab2：4 视图 / 20 页零命中 / 命中测试 / 面板遮挡 / bottom / 尺寸 / z 链
  // ========================================================================
  function fab2(){
    var api=A(),R={},sn=save();
    try{
      R.fabPerView={};
      ['flow','accounts','stats','books'].forEach(function(k){
        go(k);
        R.fabPerView[k]=$$('#ntPage .bill-fab').length;
      });
      R.otherPages=(function(){
        var bad=[];
        api.PAGES.forEach(function(p){
          if(p.id==='billing')return;
          api.setPage(p.id);api.refreshAll();
          if($$('#ntPage .bill-fab').length)bad.push(p.id);
        });
        return {checked:api.PAGES.length-1,bad:bad};
      })();
      go('flow');
      var f=$('#ntPage .bill-fab');
      R.fabInPage=f?!!$('#ntPage').contains(f):false;
      R.fabInModal=f?!!f.closest('.modal-backdrop'):false;
      R.fabRect=(function(){
        if(!f)return null;
        var r=f.getBoundingClientRect();
        return {w:Math.round(r.width),h:Math.round(r.height),
          bottomGap:Math.round(window.innerHeight-r.bottom),top:Math.round(r.top),
          innerHeight:window.innerHeight,innerWidth:window.innerWidth};
      })();
      R.fabCss=(function(){
        if(!f)return null;
        var st=getComputedStyle(f);
        return {pos:st.position,z:st.zIndex,right:st.right,bottom:st.bottom,display:st.display};
      })();
      // z 链：侧栏 60 / 遮罩 80 / toast 100
      R.zChain={side:getComputedStyle($('#ntSide')).zIndex,toast:getComputedStyle($('#toast')).zIndex,fab:null};
      R.zChain.fab=R.fabCss?R.fabCss.z:null;
      // elementFromPoint：弹层打开时，FAB 中心点必须命中遮罩
      R.hit=(function(){
        if(!f)return {err:'NO_FAB'};
        var r=f.getBoundingClientRect();
        var cx=Math.round(r.left+r.width/2),cy=Math.round(r.top+r.height/2);
        function inFab(e){return !!(e&&e.closest&&e.closest('.bill-fab'))}
        function inBd(e){return !!(e&&e.closest&&e.closest('.modal-backdrop'))}
        var before=document.elementFromPoint(cx,cy);
        api.billNewOpen();
        var during=document.elementFromPoint(cx,cy);
        var bd=getComputedStyle($('#modalRoot .modal-backdrop')||document.body).zIndex;
        api.ui.modal=null;api.renderModal();
        var after=document.elementFromPoint(cx,cy);
        return {beforeFab:inFab(before),duringFab:inFab(during),duringBackdrop:inBd(during),
          afterFab:inFab(after),backdropZ:bd};
      })();
      // 右侧编辑面板打开时 FAB 必须消失（>1080px）
      R.panel=(function(){
        go('flow');
        var f2=$('#ntPage .bill-fab'),nt=$('#nt');
        if(!f2||!nt)return {err:'NO_FAB_OR_NT'};
        var before=getComputedStyle(f2).display;
        nt.classList.add('detail-open');
        var inPanel=getComputedStyle(f2).display;
        nt.classList.remove('detail-open');
        var restored=getComputedStyle(f2).display;
        return {before:before,inPanel:inPanel,restored:restored};
      })();
      // 反向：视图头没有「＋ 记一笔」按钮
      go('flow');
      R.headNewBtn=$$('#ntPage .gline .nt-new').length;
      // 卡片头：flow/stats 无钮（noNew），accounts/books 各有自己的新建钮（P0 必须能建账户/账本）
      R.cardAction={},R.cardBtn={};
      var bp=api.pageOf('billing');
      bp.views.forEach(function(v){
        R.cardAction[v.key]=api.mainCardAction(bp,v);
        go(v.key);
        var cb=$('#ntPage .sec-action [data-act="new"]');
        R.cardBtn[v.key]=cb?tx(cb):'';
      });
      go('flow');
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // narrow：窄屏写权限与删除确认分叉（只在 --window-size 窄的时候有意义）
  // ========================================================================
  function narrow(){
    var api=A(),R={},sn=save();
    try{
      R.innerWidth=window.innerWidth;
      R.innerHeight=window.innerHeight;
      R.mobile=api.mobileViewOn();
      R.creatable={entry:api.recordCreatable('entry'),account:api.recordCreatable('account'),
        ledger:api.recordCreatable('ledger'),billcat:api.recordCreatable('billcat')};
      R.writable={amount:api.fieldWritable('entry','amount'),cat:api.fieldWritable('entry','categoryId'),
        acct:api.fieldWritable('entry','accountId'),catDir:api.fieldWritable('billcat','dir'),
        opening:api.fieldWritable('account','opening'),ledgerName:api.fieldWritable('ledger','name')};
      go('flow');
      var f=$('#ntPage .bill-fab');
      R.fab={found:!!f};
      // 窄屏侧栏是 fixed 抽屉（z-index:60）：FAB 55 必须低于它
      R.zSide=getComputedStyle($('#ntSide')).zIndex;
      R.zFab=f?getComputedStyle(f).zIndex:null;
      if(f){
        var r=f.getBoundingClientRect();
        R.fab.rect={w:Math.round(r.width),h:Math.round(r.height),
          bottomGap:Math.round(window.innerHeight-r.bottom)};
        R.fab.display=getComputedStyle(f).display;
        var cx=Math.round(r.left+r.width/2),cy=Math.round(r.top+r.height/2);
        var hitEl=document.elementFromPoint(cx,cy);
        R.fab.hitFab=!!(hitEl&&hitEl.closest&&hitEl.closest('.bill-fab'));
        R.fab.hitTag=hitEl?(String(hitEl.tagName)+'.'+String(hitEl.className||'')):'null';
        // 真点 → 弹层必须出现
        f.click();
        R.fab.modalOpen=!!$('#modalRoot .modal');
        var before=api.data.billing.entries.length;
        var inp=$('#modalRoot input[data-bf="amount"]');
        if(inp){inp.value='12.34';inp.dispatchEvent(new Event('input',{bubbles:true}))}
        var okSave=api.billSubmit();
        var after=api.data.billing.entries.length;
        R.newOnNarrow={before:before,after:after,saveRet:okSave,
          cents:(api.data.billing.entries[after-1]||{}).amount};
        R.newId=(api.data.billing.entries[after-1]||{}).id;
        // 改金额：走详情（窄屏回落弹窗）里的真实 data-pf 输入框
        R.edit=(function(){
          if(!R.newId)return {err:'NO_ID'};
          api.openRecord('entry',R.newId);
          var box=$('#modalRoot')||$('#detailPanel');
          var el=box?box.querySelector('[data-pf="amount"]'):null;
          if(!el)return {err:'NO_AMOUNT_INPUT',box:!!box};
          el.value='20.00';
          el.dispatchEvent(new Event('change',{bubbles:true}));
          var rec=api.findById(api.data.billing.entries,R.newId)||{};
          api.ui.modal=null;api.ui.detail=null;api.refreshAll();
          return {amount:rec.amount,shown:api.fmtCents(rec.amount),
            inList:tx($('#ntPage')).indexOf('20.00')>=0};
        })();
        // 删流水：窄屏必须弹确认
        var calls=[],real=window.confirm;
        window.confirm=function(m){calls.push(String(m));return true};
        var delRet=false;
        try{delRet=api.delRec('entry',R.newId)}finally{window.confirm=real}
        R.delEntry={ret:delRet,calls:calls.length,
          deletedAt:(api.findById(api.data.billing.entries,R.newId)||{}).deletedAt};
        // 账户：不能新建 / 不能删
        calls=[];
        window.confirm=function(m){calls.push(String(m));return true};
        var accRet=false;
        try{accRet=api.delRec('account',api.data.billing.accounts[0].id)}finally{window.confirm=real}
        R.delAccount={ret:accRet,calls:calls.length,
          deletedAt:(api.data.billing.accounts[0]||{}).deletedAt||''};
      }
      // 账户 / 账本视图不能出现新建钮
      go('accounts');
      R.accNewBtn=$$('#ntPage [data-act="new"]').length;
      R.accCardAction=api.mainCardAction(api.pageOf('billing'),api.pageOf('billing').views[1]);
      R.accHasNewText=tx($('#ntPage')).indexOf('新建账户')>=0;
      go('books');
      R.bookNewBtn=$$('#ntPage [data-act="new"]').length;
      R.bookCardAction=api.mainCardAction(api.pageOf('billing'),api.pageOf('billing').views[3]);
      R.bookHasNewText=tx($('#ntPage')).indexOf('新建账本')>=0;
      go('flow');
      // 快速新增（14 类通用面板）里不得出现结构配置：account / ledger / billcat / entry
      R.quickDs=(api.QUICK_OPTS||[]).map(function(o){return o.ds});
      R.quickStruct=R.quickDs.filter(function(d){return ['account','ledger','billcat','entry'].indexOf(d)>=0});
      R.quickCount=(api.QUICK_OPTS||[]).length;
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // setdump：把某个视图的渲染 HTML 原样吐出来（用于与 v72 基线的逐字比对）
  // ========================================================================
  function setdump(){
    var api=A(),R={},sn=save();
    try{
      var spec=String(window.__setkey||'settings/set').split('/');
      var pg=null;
      (api.PAGES||[]).forEach(function(p){if(p.id===spec[0])pg=p});
      if(!pg)return {err:'NO_PAGE:'+spec[0]};
      var v=pg.views.filter(function(x){return x.key===spec[1]})[0]||pg.views[0];
      api.ui.page=pg.id;
      if('setTab' in api.ui)api.ui.setTab='account';
      R.key=v.key;
      R.html=api.viewBodyHTML(pg,v);
      R.len=String(R.html).length;
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // empty4：空态文案四态（搜索 / 筛选 / 合并 / 无搜索无筛选）+ 转义
  //   为什么单独一段：emptyText 在 42 个视图上生效，改它等于改全站空态文案；
  //   而「无搜索无筛选时逐字返回 fallback」这条最容易被顺手改掉，必须逐字钉。
  //   本段刻意做成**版本无关**（v72 上也能跑）：不依赖 billing 存在，只依赖 api.emptyText。
  // ========================================================================
  function empty4(){
    var api=A(),R={},sn=save();
    try{
      var bp=(api.PAGES||[]).filter(function(p){return p.id==='billing'})[0]||null;
      var statsV=bp?bp.views.filter(function(v){return v.key==='stats'})[0]:null;
      var flowV=bp?bp.views.filter(function(v){return v.key==='flow'})[0]:null;
      var accV=bp?bp.views.filter(function(v){return v.key==='accounts'})[0]:null;
      function V(key){
        var out=null;
        (api.PAGES||[]).forEach(function(p){
          p.views.forEach(function(v){if(!out&&v.key===key&&v.ds)out=v});
        });
        return out;
      }
      // ① 无 ds 视图 + 有搜索词 → 必须逐字返回 fallback（不得说「匹配」/「清空搜索框」）
      if(statsV){
        api.ui.search='zzzz';
        var SENT='本月还没有流水，先记一笔再来看统计。';
        R.statNoDs=api.emptyText(statsV,SENT);
        R.statNoDsIsFallback=(R.statNoDs===SENT);
        // 渲染级：统计视图真的渲染出这句（空数据 + 搜索词）
        var keep=api.data.billing.entries;
        api.data.billing.entries=[];
        api.ui.page='billing';
        R.statRender=String(api.viewBodyHTML(bp,statsV)).replace(/<[^>]*>/g,'');
        api.data.billing.entries=keep;
      }
      // ② 有 ds 视图 + 搜索词 + 零结果 → 搜索文案，含关键词，且不含原 fallback
      if(flowV){
        var F1='本月还没有流水，点右下角「记一笔」开始。';
        api.ui.search='zzzz';
        R.flowSearch=api.emptyText(flowV,F1);
        api.ui.search='  zzzz  ';   // 前后空白必须被 trim
        R.flowSearchTrimmed=api.emptyText(flowV,F1);
        api.ui.search='';api.ui.vfilter['billing/flow']={dir:'in'};
        R.flowFilter=api.emptyText(flowV,F1);          // 只有筛选
        api.ui.search='zzzz';
        R.flowBoth=api.emptyText(flowV,F1);            // 搜索 + 筛选
        api.ui.search='<b>&"x';api.ui.vfilter['billing/flow']=null;
        R.flowEsc=api.emptyText(flowV,F1);             // 转义
        api.ui.search='';api.ui.vfilter['billing/flow']=null;
        R.flowPlain=api.emptyText(flowV,F1);           // 无搜索无筛选 → 逐字 fallback
        R.flowFallback=F1;
      }
      // ③ 无搜索无筛选 → 对**既有视图**逐个返回传入的 fallback 原文（版本无关）
      R.sentinel=[];
      (api.PAGES||[]).forEach(function(p){
        if(p.id==='billing')return;
        var v=null;
        p.views.forEach(function(x){if(!v&&x.ds)v=x});
        if(!v)return;
        var t='SENTINEL:'+p.id+'/'+v.key;
        var got=api.emptyText(v,t);
        R.sentinel.push({k:p.id+'/'+v.key,ok:got===t,got:got});
      });
      R.sentinelBad=R.sentinel.filter(function(x){return !x.ok});
      // ④ 账户视图（有 ds）也走同一口径，确认不是只对流水特判
      if(accV){
        api.ui.search='qq';
        R.accSearch=api.emptyText(accV,'还没有账户，点卡片右上角「新建账户」加一个。');
        api.ui.search='';
      }
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // sidebar：生活组在末位 / 既有页序 / 三处守恒
  // ========================================================================
  function sidebar(){
    var api=A(),R={},sn=save();
    try{
      R.groups=api.GROUPS.slice();
      R.pageIds=api.PAGES.map(function(p){return p.id});
      R.pageLabels=api.PAGES.map(function(p){return p.label});
      R.billingGroup=(api.pageOf('billing')||{}).group||null;
      // 侧栏真实 DOM 顺序
      var labels=$$('#ntTree .nav-label').map(function(x){return tx(x)});
      R.navLabels=labels;
      var links=$$('#ntTree .nav-link').map(function(x){return x.getAttribute('data-page')});
      R.navPages=links;
      R.lastNavPage=links.length?links[links.length-1]:null;
      // 「记账」可点
      var b=$('#ntTree .nav-link[data-page="billing"]');
      R.billingLinkFound=!!b;
      if(b){
        R.billingLinkText=tx(b);
        b.click();
        R.pageAfterClick=api.ui.page;
      }
      // v72 三处守恒
      R.pageForAction=(api.pageForDs('action')||{}).page||null;
      R.pageForHabitlog=(api.pageForDs('habitlog')||{}).page||null;
      R.defActionStatus=(function(){
        var v=api.viewForDs('action');
        if(!v||typeof v.newDef!=='function')return null;
        return (v.newDef()||{}).status||null;
      })();
      // 每个既有页的第一个视图 key（用于与 v72 逐页比对；记账页单独排除）
      R.pageViewKeys=api.PAGES.map(function(p){
        return p.id+':'+p.views.map(function(v){return v.key}).join(',');
      });
      R.pageCount=api.PAGES.length;
      R.viewCount=api.PAGES.reduce(function(a,p){return a+p.views.length},0);
      return R;
    }finally{restore(sn)}
  }

  // ========================================================================
  // guard：保存钮三态 + billSubmit 直调校验（绕过 DOM disabled）
  // ========================================================================
  function guard(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var before=b.entries.length;
      api.billNewOpen();
      var btn=$('#modalRoot [data-act="billsave"]');
      var inp=$('#modalRoot input[data-bf="amount"]');
      if(!btn||!inp)return {err:'NO_BTN_OR_INPUT'};
      function feed(v){
        inp.value=v;
        inp.dispatchEvent(new Event('input',{bubbles:true}));
        return btn.disabled;
      }
      R.btn={initial:btn.disabled,initialHint:tx($('#billAmtHint')),
        onFilled:feed('17.68'),backToEmpty:feed(''),onZero:feed('0'),onInvalid:feed('1.005'),
        hintEmpty:tx($('#billAmtHint')),focusAfter:document.activeElement===inp};
      // ⚠️ 反向：不看 disabled，直接把各种金额喂给 billSubmit（脚本调用 / 回车提交的真实路径）
      function callWith(v){
        var el=$('#modalRoot input[data-bf="amount"]');
        if(el)el.value=v;
        if(!api.ui.modal)api.billNewOpen();
        var n0=api.data.billing.entries.length;
        var ret=api.billSubmit();
        var n1=api.data.billing.entries.length;
        var stillOpen=!!$('#modalRoot .modal');
        return {ret:ret,grew:n1-n0,stillOpen:stillOpen};
      }
      R.empty=callWith('');
      R.zero=callWith('0');
      R.invalid=callWith('1.005');
      R.alpha=callWith('abc');
      R.neg=callWith('-5');
      R.move=callWith('17.68');
      R.saved=(b.entries.length?b.entries[b.entries.length-1]:{});
      R.savedCents=R.saved.amount;
      R.savedDate=R.saved.date;
      R.savedTime=R.saved.time;
      R.savedCat=!!R.saved.categoryId;
      R.modalClosed=!$('#modalRoot .modal');
      // 记录方式（PRD B-03 详情行「记录方式」）
      R.savedSrc=R.saved.src;
      // 三处显示一致（同一个 amount 在 表格 / 编辑器 / 手机只读）
      function show(v){
        var f=api.fieldByKey('entry','amount');
        return {fmt:api.fmtCents(v),cell:api.cellHTML('entry',f,{amount:v}),
          panel:api.panelInput('entry',f,v,{}),ro:api.roFieldHTML('entry',f,v)};
      }
      R.show100=show(100);
      R.show1768=show(1768);
      R.show0=show(0);
      // 逐字提取三处真正显示出来的字符串（不是"包含子串"就算）
      function strip(h){
        return String(h==null?'':h).replace(/<[^>]*>/g,'')
          .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
          .replace(/&#39;/g,"'").replace(/&amp;/g,'&').replace(/^\s+|\s+$/g,'');
      }
      function disp(v){
        var f=api.fieldByKey('entry','amount');
        var cell=api.cellHTML('entry',f,{amount:v});
        var panel=api.panelInput('entry',f,v,{});
        var ro=api.roFieldHTML('entry',f,v);
        var mv=String(panel).match(/value="([^"]*)"/);
        return {fmt:api.fmtCents(v),cellText:strip(cell),panelVal:mv?mv[1]:null,roText:strip(ro),
          rawCell:String(cell).slice(0,120),rawPanel:String(panel).slice(0,160),rawRo:String(ro).slice(0,120)};
      }
      R.disp100=disp(100);
      R.disp1768=disp(1768);
      R.disp0=disp(0);
      return R;
    }finally{restore(sn)}
  }

  window.__qa73={money:money,flow3:flow3,balance2:balance2,accept:accept,
    fab2:fab2,narrow:narrow,sidebar:sidebar,guard:guard,setdump:setdump,empty4:empty4};
})();
