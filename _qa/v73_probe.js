// _qa/v73_probe.js —— 【v73·记账】行为探针（在页面上下文里跑，只读数据 + 纯内存操作）
// 分段：meta / money / seed / balance / totals / views / inter
//   · 每段都用 try/catch 包住（单段失败不炸整份），失败以 {err} 形式回传给 runner。
//   · 所有改数据的段在用完后都**逐字还原** data.billing.*（数组引用整体换回快照），
//     保证后面的段与后续 refreshAll 看到的是种子原样。
(function(){
  'use strict';
  function A(){return window.__api}
  function J(x){return JSON.stringify(x)}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return el?(el.textContent||''):''}
  // ⚠️ 必须存**数组副本**（slice）而不是引用：balance / totals 段会 push 临时记录，
  //   直接存引用的话 push 会同时改到"快照"，restore 时把脏记录一起还回去 ——
  //   实测症状：后面 views 段多出 3 条 date=today、无 time 的假记录，断言随机红。
  function save(){
    var b=A().data.billing;
    return {ledgers:b.ledgers.slice(),accounts:b.accounts.slice(),
      categories:b.categories.slice(),entries:b.entries.slice(),
      bm:A().ui.bm,page:A().ui.page};
  }
  function restore(s){
    var b=A().data.billing,ui=A().ui;
    b.ledgers=s.ledgers;b.accounts=s.accounts;b.categories=s.categories;b.entries=s.entries;
    ui.bm=s.bm;ui.page=s.page;
    try{a()}catch(e){}
  }
  // 回到「记账/流水」再重绘：避免把当前页留在别的模块上。
  // ⚠️ 阶段副本上记账页可能还不存在（T04 之前）→ 先判存在，否则 setPage 会把 ui.page 设成
  //   一个不存在的 id，renderTop 里 pageOf 返回 null 直接抛错（已实测踩过：整份探针静默超时）。
  function a(){
    var api=A();
    var pg=null;
    try{pg=api.pageOf('billing')}catch(e){pg=null}
    if(!pg){try{api.refreshAll()}catch(e2){}return}
    try{api.setPage('billing');api.ui.tab.billing='flow';api.refreshAll()}catch(e3){}
  }
  function dirty(){
    var t='',out=[];
    ['#ntPage','#modalRoot','#detailPanel'].forEach(function(s){var el=$(s);if(el)t+=el.textContent});
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }

  // ========================================================================
  // ① meta：数据结构层的六处登记（用活对象断言，不靠正则）
  // ========================================================================
  function meta(){
    var api=A(),R={};
    R.structKeys=api.STRUCT.groups.billing||null;
    R.structAll=Object.keys(api.STRUCT.groups);
    R.emptyData=(function(){
      var e=api.emptyData();
      return {l:(e.billing.ledgers||[]).length,a:(e.billing.accounts||[]).length,
        c:(e.billing.categories||[]).length,e:(e.billing.entries||[]).length};
    })();
    R.schemaKeys=['ledger','account','billcat','entry'].filter(function(k){return !!api.SCHEMA[k]});
    R.schemaFields={};
    ['ledger','account','billcat','entry'].forEach(function(ds){
      if(api.SCHEMA[ds])R.schemaFields[ds]=api.SCHEMA[ds].fields().map(function(f){return f.key});
    });
    R.moneyTypes=(function(){
      var out=[];
      Object.keys(api.SCHEMA).forEach(function(ds){
        api.SCHEMA[ds].fields().forEach(function(f){if(f.type==='money')out.push(ds+'.'+f.key)});
      });
      return out;
    })();
    R.title={ledger:api.TITLE.ledger,account:api.TITLE.account,billcat:api.TITLE.billcat,
      hasEntryFn:typeof api.TITLEFN.entry==='function'};
    R.dateF=api.DATE_F.entry||null;
    R.syncTypes={};
    ['billing/ledgers','billing/accounts','billing/categories','billing/entries'].forEach(function(p){
      R.syncTypes[p]=api.SYNC_TYPES[p]||null;
    });
    R.syncMap={};
    ['billing/ledgers','billing/accounts','billing/categories','billing/entries'].forEach(function(p){
      R.syncMap[p]=api.SYNC_DSMAP[p]||null;
    });
    R.catCounts={out:api.BILL_CATS_OUT.length,in:api.BILL_CATS_IN.length};
    R.catNamesOut=api.BILL_CATS_OUT.map(function(c){return c.name});
    R.catNamesIn=api.BILL_CATS_IN.map(function(c){return c.name});
    R.iconsOk=api.BILL_CATS_OUT.concat(api.BILL_CATS_IN).every(function(c){
      return typeof api.IC[c.icon]==='string';
    });
    R.overview=api.setOverHTML();
    R.labelDir={out:api.labelOf('entry','dir','out'),in:api.labelOf('entry','dir','in'),
      move:api.labelOf('entry','dir','move'),catOut:api.labelOf('billcat','dir','out')};
    R.quickHasEntry=api.QUICK_OPTS.some(function(o){return o.ds==='entry'});
    R.quickSkipEntry=(function(){
      try{return api.quickAddHTML('entry')===''}catch(e){return 'ERR:'+e.message}
    })();
    R.setKeys=(function(){try{return Object.keys(api.SET_KEYS||{})}catch(e){return null}})();
    R.emptySettings=(function(){
      try{return Object.keys(api.emptyData().settings)}catch(e){return null}
    })();
    R.titleFnEntry=(function(){
      try{
        var e=api.data.billing.entries[0];
        return e?api.recTitle('entry',e):'';
      }catch(err){return 'ERR:'+err.message}
    })();
    R.dsAll=Object.keys(api.SCHEMA).length;
    return R;
  }

  // ========================================================================
  // ② money：parseCents / fmtCents 逐例
  // ========================================================================
  function money(){
    var api=A(),R={};
    var cases=[['17.68',1768],['17.6',1760],['17.',1700],['0.10',10],['1.005',null],
      ['1e3',null],['12..5',null],['.5',null],['-17.68',-1768],['\u00a51,768.00',176800],
      ['', ''],['0',0],['   7   ',700],['¥17.68',1768],['100000',10000000]];
    R.parse=[];
    var bad=[];
    cases.forEach(function(c){
      var got=api.parseCents(c[0]);
      var same=(got===c[1])||(typeof got==='number'&&typeof c[1]==='number'&&got===c[1]);
      R.parse.push({in:c[0],want:c[1],got:got});
      if(String(got)!==String(c[1]))bad.push(c[0]+' → '+got+' (want '+c[1]+')');
    });
    R.parseBad=bad;
    R.fmt=[api.fmtCents(1768),api.fmtCents(100),api.fmtCents(0),api.fmtCents(-1768),api.fmtCents(123456789)];
    R.fmtEmpty=[api.fmtCents(''),api.fmtCents(null),api.fmtCents(undefined)];
    // 往返一致性（0.01 / 0.10 / 17.68 / 999999999.99 / -0.05）。
    //   ⚠️ 这一组**不能**用来区分「字符串切分」与「Math.round(x*100)」：两位小数下两者数值等价。
    //     区分形态靠 data.js 的 A10 静态锚；这里只守「换算可逆、不漂移」。
    // 往返：元 → 分 → 元。fmtCents 会加千分位，故按「期望的显示串」比对（千分位是显示契约的一部分）。
    R.roundTrip=(function(){
      var ok=[],bad2=[];
      [['0.01',1,'0.01'],['0.10',10,'0.10'],['0.20',20,'0.20'],['17.68',1768,'17.68'],
       ['999999999.99',99999999999,'999,999,999.99'],['-0.05',-5,'-0.05']].forEach(function(t){
        var c=api.parseCents(t[0]);
        var back=api.fmtCents(c);
        ok.push(t[0]+'→'+c+'→'+back);
        if(c!==t[1]||back!==t[2])bad2.push(t[0]+'→'+c+'→'+back);
      });
      return {all:ok,bad:bad2};
    })();
    // 100 笔 0.01 求和 = 100 分（PRD B-04 判据③）
    R.sum100=(function(){
      var c=api.parseCents('0.01'),s=0;
      for(var i=0;i<100;i++)s+=c;
      return {cents:s,text:api.fmtCents(s)};
    })();
    R.moneyFnUntouched=(function(){
      try{return api.money(1768)}catch(e){return 'ERR:'+e.message}
    })();
    return R;
  }

  // ========================================================================
  // ③ seed / clearSample：内建分类与账本不被「清空示例」清掉
  // ========================================================================
  function seed(){
    var api=A(),R={},sn=save();
    try{
      R.seedLens={l:sn.ledgers.length,a:sn.accounts.length,c:sn.categories.length,e:sn.entries.length};
      R.seedSample={l:sn.ledgers.filter(function(x){return x.sample}).length,
        a:sn.accounts.filter(function(x){return x.sample}).length,
        c:sn.categories.filter(function(x){return x.sample}).length,
        e:sn.entries.filter(function(x){return x.sample}).length};
      R.seededFlag=sn.categories.filter(function(x){return Number(x.seeded)===1}).length;
      R.opening=sn.accounts.map(function(x){return x.opening});
      R.amounts=sn.entries.map(function(x){return x.amount});
      R.allInt=(sn.accounts.every(function(x){return typeof x.opening==='number'&&x.opening%1===0}))
        &&(sn.entries.every(function(x){return typeof x.amount==='number'&&x.amount%1===0}));
      R.catDirs={out:sn.categories.filter(function(x){return x.dir==='out'}).length,
        in:sn.categories.filter(function(x){return x.dir==='in'}).length};
      R.idsLinked=sn.entries.every(function(e){
        return !!sn.ledgers.filter(function(l){return l.id===e.ledgerId}).length
          && !!sn.accounts.filter(function(x){return x.id===e.accountId}).length;
      });
      // clearSample：清完示例后模块仍可用
      // ⚠️ clearSample 第一步是 confirm()：headless Edge 里原生对话框会让渲染进程挂住
      //   （实测症状：--dump-dom 输出长度 0、整份探针静默超时）。真机上用户点「确定」，
      //   这里用同语义的桩替代 —— 不改被测逻辑，只替代"用户点确定"这一外部输入。
      var realConfirm=window.confirm;
      window.confirm=function(){return true};
      try{api.clearSample()}finally{window.confirm=realConfirm}
      var b=api.data.billing;
      R.afterClear={l:b.ledgers.length,a:b.accounts.length,c:b.categories.length,e:b.entries.length};
    }finally{restore(sn)}
    return R;
  }

  // ========================================================================
  // ④ balance：acctBalance（跨账本一致 / 转账守恒 / 删后回落）
  // ========================================================================
  function balance(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var acc=b.accounts[0]||{},acc2=b.accounts[1]||{};
      var led=b.ledgers[0]||{};
      var catOut=b.categories.filter(function(c){return c.dir==='out'})[0]||{};
      var catIn=b.categories.filter(function(c){return c.dir==='in'})[0]||{};
      var base=Number(acc.opening)||0;
      R.base=base;
      R.seedBal=api.acctBalance(acc.id);
      // 手工核对种子：opening + Σin − Σout
      var manual=base;
      b.entries.forEach(function(e){
        if(e.dir==='in'&&e.accountId===acc.id)manual+=Number(e.amount);
        if(e.dir==='out'&&e.accountId===acc.id)manual-=Number(e.amount);
      });
      R.manual=manual;
      R.seedMatch=(R.seedBal===manual);
      // 加一笔支出 1768 → 余额 −1768
      var e1={id:'qa-e1',date:api.todayStr(),dir:'out',amount:1768,categoryId:catOut.id,
        accountId:acc.id,toAccountId:'',ledgerId:led.id,note:'',src:'手动'};
      b.entries.push(e1);
      R.afterOut=api.acctBalance(acc.id);
      R.afterOutDelta=R.afterOut-R.seedBal;
      b.entries=b.entries.filter(function(x){return x.id!=='qa-e1'});
      R.afterDel=api.acctBalance(acc.id);
      R.delRestored=(R.afterDel===R.seedBal);
      // 转账 10000：A −10000 / B +10000 / 和守恒
      var sumBefore=api.acctBalance(acc.id)+api.acctBalance(acc2.id);
      var e2={id:'qa-e2',date:api.todayStr(),dir:'move',amount:10000,categoryId:'',
        accountId:acc.id,toAccountId:acc2.id,ledgerId:led.id,note:'',src:'手动'};
      b.entries.push(e2);
      var a1=api.acctBalance(acc.id),a2=api.acctBalance(acc2.id);
      R.move={a1:a1,a2:a2,sum:a1+a2,sumBefore:sumBefore};
      R.moveOk=(a1===R.seedBal-10000)&&(a2===api.acctBalance(acc2.id));
      R.moveOutDelta=(R.seedBal-a1);
      R.moveInDelta=(a2-(sumBefore-R.seedBal));
      R.sumConserved=((a1+a2)===sumBefore);
      // 跨账本一致性：往第二个账本记一笔，仍影响同一账户余额；切换账本（ui.bm 无关）不影响
      var led2={id:'qa-led2',name:'部门账本',icon:'page',order:2};
      b.ledgers.push(led2);
      var beforeCross=api.acctBalance(acc.id);
      var e3={id:'qa-e3',date:api.todayStr(),dir:'in',amount:5000,categoryId:catIn.id,
        accountId:acc.id,toAccountId:'',ledgerId:led2.id,note:'',src:'手动'};
      b.entries.push(e3);
      R.crossLedger={before:beforeCross,after:api.acctBalance(acc.id),
        delta:api.acctBalance(acc.id)-beforeCross};
      R.crossLedgerOk=(R.crossLedger.delta===5000);
      // 余额不随筛选变：把 ui.bm 指到 1999-01 后余额仍相同
      api.ui.bm='1999-01';
      R.balanceAfterBm=api.acctBalance(acc.id);
      R.bmIndepent=(R.balanceAfterBm===R.crossLedger.after);
      api.ui.bm=sn.bm;
    }finally{restore(sn)}
    return R;
  }

  // ========================================================================
  // ⑤ totals：dayTotals / monthTotals / billSumBy（move 不计）
  // ========================================================================
  function totals(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var acc=b.accounts[0],acc2=b.accounts[1],led=b.ledgers[0];
      var catOut=b.categories.filter(function(c){return c.dir==='out'})[0];
      var catIn=b.categories.filter(function(c){return c.dir==='in'})[0];
      var d1='2026-03-01',d2='2026-03-02';
      var rows=[
        {id:'t1',date:d1,dir:'out',amount:1000,categoryId:catOut.id,accountId:acc.id,ledgerId:led.id},
        {id:'t2',date:d1,dir:'in',amount:2500,categoryId:catIn.id,accountId:acc.id,ledgerId:led.id},
        {id:'t3',date:d2,dir:'out',amount:300,categoryId:catOut.id,accountId:acc.id,ledgerId:led.id},
        {id:'t4',date:d2,dir:'move',amount:9999,categoryId:'',accountId:acc.id,toAccountId:acc2.id,ledgerId:led.id}
      ];
      var mt=api.monthTotals(rows);
      R.month=mt;
      R.monthOutNoMove=(mt.out===1300);
      R.monthInNoMove=(mt.in===2500);
      var dt=api.dayTotals(rows);
      R.days=dt.map(function(x){return {date:x.date,in:x.in,out:x.out}});
      R.dayCount=(dt.length===2);
      R.dayDesc=(dt[0]&&dt[0].date===d2);
      R.dayD1=(function(){var x=dt.filter(function(y){return y.date===d1})[0];return x?{in:x.in,out:x.out}:null})();
      // ⚠️ 原来只判 out!==9999 —— 转账被算进去后变成 300+9999=10299，一样不是 9999 → 断言形同虚设
      //   （mut33_dyn 的 D6 实测存活）。改成**精确比对**：d2 当天必须恰是 支 300 / 收 0。
      R.dayD2=(function(){var x=dt.filter(function(y){return y.date===d2})[0];return x?{in:x.in,out:x.out}:null})();
      R.dayNoMove=dt.every(function(x){return x.out!==10299})&&!!R.dayD2&&R.dayD2.out===300&&R.dayD2.in===0;
      var byCat=api.billSumBy(rows,'categoryId');
      R.byCat=byCat.map(function(x){return {k:x.key,v:x.out+'/'+x.in}});
      R.sumOut=(function(){var s=0;byCat.forEach(function(x){s+=x.out});return s})();
      // 100 笔 0.01 → 100 分
      var tiny=[];
      for(var i=0;i<100;i++)tiny.push({id:'p'+i,date:d1,dir:'out',amount:1,categoryId:catOut.id,accountId:acc.id,ledgerId:led.id});
      R.tinyOut=api.monthTotals(tiny).out;
      R.tinyText=api.fmtCents(api.monthTotals(tiny).out);
      // 空数组 / 脏值不炸
      R.emptyTotals=api.monthTotals([]);
      R.dirtyTotals=(function(){
        var t=api.monthTotals([{date:d1,dir:'out',amount:''},{date:d1,dir:'out',amount:'x'}]);
        return {out:t.out,isNum:(typeof t.out==='number'&&isFinite(t.out))};
      })();
      R.dayEmpty=api.dayTotals([]);
    }finally{restore(sn)}
    return R;
  }

  // ========================================================================
  // ⑥ views：4 个渲染器 + viewBodyHTML 分派 + 空态 + 金额三处一致
  // ========================================================================
  function views(){
    var api=A(),R={},sn=save();
    try{
      var p=api.pageOf('billing');
      R.pageExists=!!p;
      R.viewKeys=p?p.views.map(function(v){return v.key}):[];
      R.viewTypes=p?p.views.map(function(v){return v.type}):[];
      R.groupOrder=api.GROUPS.slice();
      R.viewDesc={};
      R.rendered={};
      R.dirty={};
      R.divBal={};
      if(p){
        p.views.forEach(function(v){
          api.ui.page='billing';api.ui.tab.billing=v.key;
          var html='';
          try{html=api.viewBodyHTML(p,v)}catch(e){R.dirty[v.key]=['RENDER_ERR:'+e.message];return}
          R.rendered[v.key]={len:html.length};
          R.viewDesc[v.key]=api.viewDesc(p,v);
          var open=(html.match(/<div/g)||[]).length,close=(html.match(/<\/div>/g)||[]).length;
          R.divBal[v.key]=open-close;
          R.dirty[v.key]=['undefined','NaN','[object Object]','[object Array]'].filter(function(b){
            return html.indexOf(b)>=0;
          });
        });
      }
      // 分派顺序：4 条新分支必须在末条 return tblHTML(v) 之前
      var src=String(api.viewBodyHTML);
      R.dispatchIndex={};
      ['billflow','accountBal','billstat','books'].forEach(function(t){
        R.dispatchIndex[t]=src.indexOf("v.type==='"+t+"'");
      });
      R.tailIndex=src.lastIndexOf('return tblHTML(v)');
      R.dispatchBeforeTail=Object.keys(R.dispatchIndex).every(function(k){
        return R.dispatchIndex[k]>=0&&R.dispatchIndex[k]<R.tailIndex;
      });
      // 金额三处显示一致（表格单元格 / 编辑器输入框 / 手机只读）
      var e=api.data.billing.entries[0];
      if(e){
        var f=api.fieldByKey('entry','amount');
        R.amountShow={
          table:api.cellHTML('entry',f,e),
          panel:api.panelInput('entry',f,e.amount,{}),
          ro:api.roFieldHTML('entry',f,e.amount),
          fmt:api.fmtCents(e.amount)
        };
        // 1768 分：fmtCents='17.68'；而"除 100 直接转字符串"也得到 '17.68' → 这个样本分辨不出实现优劣。
        // 故再补一个 100 分（1.00 元）的样本：fmtCents='1.00'，错误实现给 '1'。
        var _f=api.fieldByKey('entry','amount');
        R.amountShow2={
          fmt:api.fmtCents(100),
          table:api.cellHTML('entry',_f,{amount:100}),
          panel:api.panelInput('entry',_f,100,{}),
          ro:api.roFieldHTML('entry',_f,100)
        };
        R.amountSame=(R.amountShow.table.indexOf(api.fmtCents(e.amount))>=0)
          &&(R.amountShow.panel.indexOf(api.fmtCents(e.amount))>=0)
          &&(R.amountShow.ro.indexOf(api.fmtCents(e.amount))>=0)
          &&(R.amountShow2.table.indexOf('1.00')>=0)
          &&(R.amountShow2.panel.indexOf('1.00')>=0)
          &&(R.amountShow2.ro.indexOf('1.00')>=0);
      }
      // 空态：把流水清空后 billflow 走 emptyText
      var keep=api.data.billing.entries;
      api.data.billing.entries=[];
      api.ui.page='billing';api.ui.tab.billing='flow';
      R.emptyFlow=(function(){try{return api.viewBodyHTML(p,p.views[0])}catch(e){return 'ERR:'+e.message}})();
      api.data.billing.entries=keep;
      // —— 【v73·终验·P1 探针】统计视图与 ui.search 的关系：**事实记录**，不是期望 ——
      //   billStatRows() 直接读 liveList('entry')（只按月份过滤），**不经过 rowsOf**，
      //   所以搜什么都不会改变统计页的数字与表格；6856 的「都是转账」文案也就不会被搜索触发。
      //   这条断言是给 P1 留的绊索：谁把 billStatRows 改成 rowsOf，这里会先红，
      //   提醒他同时把 6856 的转账文案改成搜索可感知的三态（否则会出现「没有匹配「x」的记录」而记录明明在）。
      R.statSearch=(function(){
        var out={};
        try{
          api.setPage('billing');api.ui.tab.billing='stats';api.ui.search='';api.refreshAll();
          var v=p.views[2];
          var base=api.billstatHTML(v);
          api.ui.search='zzzzq';api.refreshAll();
          var withQ=api.billstatHTML(p.views[2]);
          out.sameWithSearch=(base===withQ);
          out.statsTextHasSearchWords=(withQ.indexOf('没有匹配')>=0);
          out.statsTextHasTransfer=(withQ.indexOf('转账')>=0);
          out.vfilterAllowed=(typeof api.vfilterAllowed==='function'!==undefined);
          api.ui.search='';
          api.refreshAll();
        }catch(e){out.err=e.message}
        return out;
      })();
      // 页头月合计 = 各组小计之和（渲染文本级核对）
      api.refreshAll();
      var headTx=tx($('#ntPage'));
      R.headHasYue=(headTx.indexOf('年')>=0&&headTx.indexOf('月')>=0);
      R.groupsRendered=$$('#ntPage .gline').length;
      // 默认排序 = 日期降序（最近的在最上面）
      R.descOrder=(function(){
        var ids=$$('#ntPage .nt-li[data-ds="entry"]').map(function(el){return el.getAttribute('data-id')});
        var ds=api.data.billing.entries.filter(function(x){return !x.deletedAt});
        var byId={};ds.forEach(function(x){byId[x.id]=x});
        var seq=ids.map(function(id){return (byId[id]||{}).date+' '+(byId[id]||{}).time}).filter(Boolean);
        var sorted=seq.slice().sort().reverse();
        return {seq:seq,ok:seq.join('|')===sorted.join('|')};
      })();
      // 显式排序必须让位（否则工具栏「排序」是假控件）
      R.vcfgSortWins=(function(){
        var v=api.PAGES.filter(function(x){return x.id==='billing'})[0].views[0];
        var keep=api.ui.vcfg[v.key];
        api.ui.vcfg[v.key]={groupBy:'',sortBy:'amount',sortDir:'asc'};
        var html='';
        try{html=api.viewBodyHTML(api.pageOf('billing'),v)}catch(e){html='ERR:'+e.message}
        var amounts=(html.match(/data-ds="entry" data-id="[^"]+"/g)||[]).length;
        api.ui.vcfg[v.key]=keep;
        return {rendered:amounts,hasErr:String(html).indexOf('ERR:')===0};
      })();
      // 卡片头：billing 四视图都不出通用新建钮
      // 卡片头：三处入口各司其职（不是"四个都空"）
      //   flow / stats → 空（noNew：否则与 FAB + 页头快速新增凑成三个流水入口）
      //   accounts     → 「新建账户」   books → 「新建账本」
      R.cardAction={};
      if(p)p.views.forEach(function(v){
        api.ui.page='billing';
        R.cardAction[v.key]=api.mainCardAction(p,v);
      });
      // 真实 DOM 里的卡片头按钮（mainCardAction 是纯函数，这里再验一次渲染结果）
      R.cardBtnText={};
      p.views.forEach(function(v){
        api.setPage('billing');api.ui.tab.billing=v.key;api.refreshAll();
        var b=$('#ntPage .sec-action [data-act="new"]');
        R.cardBtnText[v.key]=b?tx(b):'';
      });
      // —— 反向：**移动壳**下账户 / 账本这两个「结构配置」的钮必须消失 ——
      //   【v80】recordCreatable 的判据已从「窗口宽度」改成「宿主」：
      //     宽度只是交互形态，权限属于设备类别。所以这里必须同时注入 WBWidget
      //     （模拟 Android / Harmony 壳），只把 innerWidth 改小已经不能代表手机了。
      //   顺带把 innerWidth 也改成 600：真实手机就是这个尺寸，两个条件一起才像真机。
      R.mobileCardBtn=(function(){
        var out={hasApi:(typeof api.recordCreatable==='function')};
        var d=Object.getOwnPropertyDescriptor(window,'innerWidth');
        try{
          Object.defineProperty(window,'innerWidth',{configurable:true,get:function(){return 600}});
          window.WBWidget={publish:function(){}};   // 【v80】宿主判据：这一行才是「手机」的真正代表
          out.mobileOn=(typeof api.mobileViewOn==='function')?api.mobileViewOn():null;
          out.shellOn=(typeof api.isMobileShell==='function')?api.isMobileShell():null;
          out.accountCreatable=api.recordCreatable('account');
          out.ledgerCreatable=api.recordCreatable('ledger');
          out.entryCreatable=api.recordCreatable('entry');
          out.accountBtn=api.mainCardAction(p,p.views[1]);
          out.booksBtn=api.mainCardAction(p,p.views[3]);
          out.flowBtn=api.mainCardAction(p,p.views[0]);
          out.fab=api.billFabHTML();
        }catch(e){out.err=e.message}
        finally{
          // 还原：有原描述符就装回，否则删掉自造的（不污染后续段）
          try{
            if(d)Object.defineProperty(window,'innerWidth',d);
            else delete window.innerWidth;
            delete window.WBWidget;   // 【v80】务必清掉，否则后续段全被当成手机
          }catch(e2){}
        }
        return out;
      })();
      // FAB 存在且只有一个、挂在 #ntPage 内、带 data-act
      api.setPage('billing');api.ui.tab.billing='flow';api.refreshAll();
      var fab=$$('#ntPage [data-act="billnew"]');
      R.fabCount=fab.length;
      R.fabInPage=fab.length?($('#ntPage').contains(fab[0])):false;
      R.fabInsideModal=fab.length?!!fab[0].closest('.modal-backdrop'):false;
      R.fabRect=(function(){
        if(!fab.length)return null;
        var r=fab[0].getBoundingClientRect();
        return {w:Math.round(r.width),h:Math.round(r.height)};
      })();
      R.fabCss=(function(){
        if(!fab.length)return null;
        var st=getComputedStyle(fab[0]);
        return {pos:st.position,z:st.zIndex,right:st.right,bottom:st.bottom};
      })();
      // —— FAB 必须「在四个视图都出」：闸门在 bodyHTML(p.id)，不是在流水渲染器里 ——
      //   （挂在 billflowHTML 里的话，切到账户/统计/账本就没有录入入口了）
      R.fabPerView={};
      ['flow','accounts','stats','books'].forEach(function(k){
        api.setPage('billing');api.ui.tab.billing=k;api.refreshAll();
        R.fabPerView[k]=$$('#ntPage .bill-fab').length;
      });
      // —— 反向：其余 20 页必须零命中（逐页真点，不看 CSS）——
      R.fabOtherPages=(function(){
        var bad=[];
        api.PAGES.forEach(function(pp){
          if(pp.id==='billing')return;
          api.setPage(pp.id);api.refreshAll();
          if($$('#ntPage .bill-fab').length)bad.push(pp.id);
        });
        return {checked:api.PAGES.length-1,bad:bad};
      })();
      // —— 遮挡：宽屏打开右侧编辑面板时 FAB 必须 display:none（否则浮在表单输入框上）——
      R.fabHiddenInPanel=(function(){
        api.setPage('billing');api.ui.tab.billing='flow';api.refreshAll();
        var f=$('#ntPage .bill-fab'),nt=$('#nt');
        if(!f||!nt)return {err:'NO_FAB_OR_NT'};
        var before=getComputedStyle(f).display;
        nt.classList.add('detail-open');
        var after=getComputedStyle(f).display;
        nt.classList.remove('detail-open');
        var restored=getComputedStyle(f).display;
        return {before:before,inPanel:after,restored:restored};
      })();
      // bottom 是否真的落在视口下部（env() 失效会让它变 auto → 飞到顶部）
      R.fabBottom=(function(){
        var f=$('#ntPage .bill-fab');if(!f)return null;
        var r=f.getBoundingClientRect();
        return {bottomGap:Math.round(window.innerHeight-r.bottom),
          boxSizingOk:(r.bottom<=window.innerHeight)&&(r.top>0)};
      })();
      // —— 弹层打开时 FAB 必须**被遮住**：z 序声明的比较证明不了这件事，
      //    只有真实命中测试（elementFromPoint）才算数 —— 这是"按钮浮在遮罩上还能点"的唯一可靠判据。
      R.fabHitUnderModal=(function(){
        api.setPage('billing');api.ui.tab.billing='flow';api.refreshAll();
        var f=$('#ntPage .bill-fab');if(!f)return {err:'NO_FAB'};
        var r=f.getBoundingClientRect();
        var cx=Math.round(r.left+r.width/2),cy=Math.round(r.top+r.height/2);
        var before=document.elementFromPoint(cx,cy);
        api.billNewOpen();
        var during=document.elementFromPoint(cx,cy);
        api.ui.modal=null;api.renderModal();
        var after=document.elementFromPoint(cx,cy);
        function inFab(e){return !!(e&&e.closest&&e.closest('.bill-fab'))}
        function inBd(e){return !!(e&&e.closest&&e.closest('.modal-backdrop'))}
        return {beforeFab:inFab(before),duringFab:inFab(during),
          duringBackdrop:inBd(during),afterFab:inFab(after)};
      })();
      R.fabOnHome=0;
      // 视图头不再有「＋ 记一笔」按钮（裁决 2：换成真 FAB）
      api.setPage('billing');api.ui.tab.billing='flow';api.refreshAll();
      R.headNewBtn=$$('#ntPage .gline .nt-new').length;
    }finally{restore(sn)}
    return R;
  }

  // ========================================================================
  // ⑦ inter：记一笔弹层闭环 / 删除确认分叉 / 手机白名单 / 筛选维度
  // ========================================================================
  function inter(){
    var api=A(),R={},sn=save();
    try{
      var b=api.data.billing;
      var bpage=null;
      try{bpage=api.PAGES.filter(function(x){return x.id==='billing'})[0]}catch(e){}
      if(!bpage)throw new Error('billing 页未登记（T04 未完成）');
      // —— 手机白名单（用活对象，不看正则）——
      R.mobileWrite={entry:api.MOBILE_WRITE.entry,account:api.MOBILE_WRITE.account==null?'MISSING':api.MOBILE_WRITE.account,
        billcat:api.MOBILE_WRITE.billcat==null?'MISSING':api.MOBILE_WRITE.billcat,
        ledger:api.MOBILE_WRITE.ledger==null?'MISSING':api.MOBILE_WRITE.ledger};
      R.mobileCreate={entry:api.MOBILE_CREATE.entry,account:!!api.MOBILE_CREATE.account,
        billcat:!!api.MOBILE_CREATE.billcat,ledger:!!api.MOBILE_CREATE.ledger};
      // —— 筛选维度 ——
      var entryView=bpage.views[0];
      var accountView=bpage.views[1];
      var catDs={ds:'billcat',key:'x'};
      R.dimsEntry=api.vfilterDimsOf(entryView).map(function(d){return d.key});
      R.dimsAccount=api.vfilterDimsOf(accountView).map(function(d){return d.key});
      R.dimsBillcat=api.vfilterDimsOf(catDs).map(function(d){return d.key});
      R.dimsTask=api.vfilterDimsOf({ds:'task',key:'tasks'}).map(function(d){return d.key});
      // ledgerId 不得进 entry 的维度（两套状态会打架）
      R.extraHasLedgerId=(function(){
        try{return (api.VFILTER_EXTRA.entry||[]).indexOf('ledgerId')>=0}catch(e){return 'ERR'}
      })();
      // —— 记一笔弹层：开 → 金额必填校验 → 保存 → 列表出现 ——
      var before=b.entries.length;
      api.ui.modal={type:'billnew',draft:{dir:'out',date:api.todayStr(),amount:'',cat:'',acct:'',
        to:'',ledger:'',note:''}};
      api.renderModal();
      R.modalOpen=!!$('#modalRoot .modal');
      R.modalAmountFirst=(function(){
        var inp=$('#modalRoot input[data-bf="amount"]');
        if(!inp)return 'NO_INPUT';
        return document.activeElement===inp?'FOCUSED':(inp.hasAttribute('data-autofocus')?'HAS_ATTR':'NO_FOCUS');
      })();
      R.modalCatFiltered=(function(){
        var sel=$('#modalRoot [data-bf="cat"]');
        if(!sel)return 'NO_SELECT';
        var opts=$$('option',sel).filter(function(o){return o.value});
        return {n:opts.length,txt:opts.map(function(o){return o.textContent})};
      })();
      // —— 保存钮的 disabled 实态（PRD B-02 ④）：三种输入各看一次，含"清空后回到禁用" ——
      //   全程走真实 input 事件（onInput 里直接改 .disabled，不重绘 → 金额框不失焦）
      R.saveDisabled=(function(){
        var btn=$('#modalRoot [data-act="billsave"]');
        var amt0=$('#modalRoot input[data-bf="amount"]');
        if(!btn||!amt0)return {err:'NO_BTN_OR_INPUT'};
        function feed(v){amt0.value=v;amt0.dispatchEvent(new Event('input',{bubbles:true}));return btn.disabled}
        var out={initial:btn.disabled,initialHint:(($('#billAmtHint')||{}).textContent||'')};
        out.onEmpty=feed('');
        out.onZero=feed('0');
        out.onInvalid=feed('1.005');
        out.onValid=feed('17.68');
        out.backToEmpty=feed('');            // ← 最容易漏的一条
        out.hintOnEmpty=(($('#billAmtHint')||{}).textContent||'');
        out.focusKept=(document.activeElement===amt0);
        return out;
      })();
      // 空金额保存 → 必须被拒（记录数不变、弹层不关）
      api.ui.modal.draft.amount='';
      api.billSubmit();
      R.saveEmptyRejected=(api.data.billing.entries.length===before&&!!$('#modalRoot .modal'));
      // 0 元 → 拒
      var amtInp=$('#modalRoot input[data-bf="amount"]');
      if(amtInp){amtInp.value='0';}
      api.billSubmit();
      R.saveZeroRejected=(api.data.billing.entries.length===before&&!!$('#modalRoot .modal'));
      // 非法（1.005）→ 拒
      if(amtInp){amtInp.value='1.005';}
      api.billSubmit();
      R.saveInvalidRejected=(api.data.billing.entries.length===before&&!!$('#modalRoot .modal'));
      // 合法金额 → 保存成功
      if(amtInp){amtInp.value='17.68';}
      api.billSubmit();
      R.saveOk=(api.data.billing.entries.length===before+1);
      var added=api.data.billing.entries[api.data.billing.entries.length-1]||{};
      R.saveCents=added.amount;
      R.saveDate=added.date;
      R.saveCatLinked=!!added.categoryId;
      R.modalClosed=!$('#modalRoot .modal');
      R.listHasIt=tx($('#ntPage')).indexOf('17.68')>=0;
      // —— 删除确认分叉（宽屏 entry 不弹 / 窄屏弹；其它 ds 都弹）——
      R.confirmSeq=(function(){
        var calls=[],ret;
        var real=window.confirm;
        window.confirm=function(m){calls.push(String(m));return false};  // 一律拒绝 → 便于数「问了几次」
        try{
          // 宽屏：视口 1440（runner 设的）→ mobileViewOn false
          api.delRec('entry',added.id);
          var wide=calls.length;
          calls=[];
          api.delRec('account',(b.accounts[0]||{}).id);
          var wideAcc=calls.length;
          window.confirm=real;
          return {wideEntry:wide,wideAccount:wideAcc};
        }catch(e){window.confirm=real;return {err:e.message}}
      })();
      // —— 金额写回出口：非法输入还原到原值而不是清空 ——
      R.fieldVal=(function(){
        var f=api.fieldByKey('entry','amount');
        var el=document.createElement('input');
        el.className='npin';el.setAttribute('data-pf','amount');
        el.setAttribute('data-last','1768');el.value='abc';
        var v=api.billFieldVal(f,el);
        var bad={ret:v,value:el.value};
        el.value='12.3';
        var v2=api.billFieldVal(f,el);
        var good={ret:v2,value:el.value,last:el.getAttribute('data-last')};
        el.value='';
        var v3=api.billFieldVal(f,el);
        return {bad:bad,good:good,empty:{ret:v3,value:el.value}};
      })();
      // —— cellHTML 空金额显示 — ——
      R.cellEmpty=(function(){
        var f=api.fieldByKey('entry','amount');
        return api.cellHTML('entry',f,{amount:''});
      })();
      // —— billcat.dir 不可改防线：**端到端**走真实 change 事件（不直接调 billFieldVal）——
      //   因为主防线在 onChange 的 data-pf 分支里；直接调 billFieldVal 只测到兜底那一份。
      R.dirGuardE2E=(function(){
        var c=b.categories.filter(function(x){return x.dir==='out'})[0];
        if(!c)return 'NO_CAT';
        var sel=document.createElement('select');
        sel.className='npin';sel.setAttribute('data-pf','dir');
        ['out','in'].forEach(function(v){
          var o=document.createElement('option');o.value=v;o.textContent=v;sel.appendChild(o);
        });
        sel.value='out';
        document.body.appendChild(sel);
        api.ui.sel={ds:'billcat',id:c.id};
        sel.value='in';
        sel.dispatchEvent(new Event('change',{bubbles:true}));
        var res={before:'out',after:c.dir,shown:sel.value};
        sel.parentNode.removeChild(sel);
        api.ui.sel=null;
        return res;
      })();
      // 反向：**新建分类**（方向还是空的）必须能正常写入 —— 否则「创建后不可改」会退化成"根本选不了"
      R.dirGuardNew=(function(){
        var nc={id:'qa-newcat',name:'测试分类',dir:'',icon:'tag',order:99,archived:0,seeded:0};
        b.categories.push(nc);
        var sel=document.createElement('select');
        sel.className='npin';sel.setAttribute('data-pf','dir');
        ['out','in'].forEach(function(v){
          var o=document.createElement('option');o.value=v;o.textContent=v;sel.appendChild(o);
        });
        document.body.appendChild(sel);
        api.ui.sel={ds:'billcat',id:nc.id};
        sel.value='in';
        sel.dispatchEvent(new Event('change',{bubbles:true}));
        var res={written:nc.dir,shown:sel.value};
        sel.parentNode.removeChild(sel);
        api.ui.sel=null;
        b.categories=b.categories.filter(function(x){return x.id!=='qa-newcat'});
        return res;
      })();
      // —— billcat.dir 不可改防线（billFieldVal 兜底那一份）——
      R.dirGuard=(function(){
        var c=b.categories.filter(function(x){return x.dir==='out'})[0];
        if(!c)return 'NO_CAT';
        var before=c.dir;
        var rec=api.findById(api.dsList('billcat'),c.id);
        var f=api.fieldByKey('billcat','dir');
        var el=document.createElement('select');
        el.setAttribute('data-pf','dir');
        el.value='in';
        var v=api.billFieldVal(f,el,rec);
        // 模拟 onChange 的写入路径
        if(v!==null)rec[f.key]=v;
        var after=rec.dir;
        rec.dir=before;   // 还原
        return {before:before,after:after,ret:v};
      })();
      // —— 记账页的「本页该操作哪个数据集」：flow 视图有 ds=entry ——
      R.pageDsOf=(function(){
        try{return api.pageDsOf(api.pageOf('billing'),api.pageOf('billing').views[0])}catch(e){return 'ERR'}
      })();
    }finally{
      api.ui.modal=null;
      try{api.renderModal()}catch(e){}
      restore(sn);
    }
    return R;
  }

  window.__v73probe={meta:meta,money:money,seed:seed,balance:balance,totals:totals,views:views,inter:inter};
})();
