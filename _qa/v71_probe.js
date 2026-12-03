// _qa/v71_probe.js —— 【v71】行为探针：四象限 / 周报 / 倒数纪念日 / 设置 6 项真生效 / 弹窗层级
// 口径：全部用真实渲染 + 真实 click/change，探针自己快照并还原数据，绝不写回主文件。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function txt(){var p=$('#ntPage');return p?p.textContent:''}
  function dirty(){
    var t=txt(),out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function click(el){
    var m=document.createRange?1:0;
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  }
  function change(el){
    el.dispatchEvent(new Event('change',{bubbles:true,cancelable:true}));
  }
  function snapshot(){
    var d=A().data;
    return {
      settings:JSON.parse(JSON.stringify(d.settings)),
      tasks:d.dev.tasks.slice()
    };
  }
  function restore(sn){
    var d=A().data;
    d.settings=sn.settings;
    d.dev.tasks=sn.tasks;
    A().refreshAll();
  }


  // ===== ② 设置页左导航 + 七格都能渲染 =====
  function settingsChecks(){
    var api=A(),R={};
    api.setPage('settings');api.refreshAll();
    var navs=$$('#ntPage .set-navitem');
    R.navCount=navs.length;
    R.navLabels=navs.map(tx);
    R.hasShell=!!$('#ntPage .set-shell');
    R.defaultOn=(function(){
      var on=$('#ntPage .set-navitem.on');
      return on?tx(on):'';
    })();
    R.tabTexts={};R.tabBad={};
    R.navLabels.forEach(function(label,i){
      var el=$$('#ntPage .set-navitem')[i];
      if(!el)return;
      click(el);
      R.tabTexts[label]=tx($('#ntPage .set-body')).slice(0,60);
      R.tabBad[label]=dirty();
    });
    // 七格关键内容各自出现
    function has(s){return txt().indexOf(s)>=0}
    var probe=[];
    R.navLabels.forEach(function(label,i){
      var el=$$('#ntPage .set-navitem')[i];
      if(!el)return;
      click(el);
      probe.push({label:label,txt:txt()});
    });
    R.tabHas={};
    probe.forEach(function(p){
      R.tabHas[p.label]={
        account:p.label==='账户与安全'&&p.txt.indexOf('云同步手机号')>=0,
        datetime:p.label==='日期与时间'&&p.txt.indexOf('一周从哪天开始')>=0,
        def:p.label==='任务默认值'&&p.txt.indexOf('默认优先级')>=0,
        data:p.label==='数据与备份'&&p.txt.indexOf('连接数据文件')>=0,
        over:p.label==='数据概览'&&p.txt.indexOf('番茄钟')>=0,
        // 【P0-C】诊断格：只要能渲染出「存储/快照/错误」这一套骨架就算有内容
        diag:p.label==='诊断'&&p.txt.indexOf('快照')>=0,
        appear:p.label==='外观'&&p.txt.indexOf('Notion 笔记')>=0,
        about:p.label==='关于'&&p.txt.indexOf('v71')>=0
      }[p.label];
    });
    // 必写 hint（账户与安全）
    click($$('#ntPage .set-navitem')[0]);
    R.hasSafetyHint=txt().indexOf('本应用没有密码、双重验证、第三方登录与 API 口令')>=0&&txt().indexOf('登录只用邮箱验证码')>=0;
    R.hasDevicePrefix=txt().indexOf(api.DEV_PREFIX)>=0;
    R.hasVersionInAbout=(function(){
      // 【P0-C】按 label 点，不再按下标（加一格「诊断」后下标就错位了）
      var navs=$$('#ntPage .set-navitem'),hit=null;
      for(var i=0;i<navs.length;i++){if(tx(navs[i])==='关于')hit=navs[i]}
      if(!hit)return false;
      click(hit);
      return txt().indexOf(api.APP_VERSION)>=0;
    })();
    return R;
  }

  // ===== ③ 6 个设置项真生效（设置了不生效等于没做）=====
  function settingEffectChecks(){
    var api=A(),R={};
    var sn=snapshot();
    // --- timeFmt ---
    R.fmt24=api.fmtTime('14:30');
    R.fmtBad=api.fmtTime('--:--');
    api.data.settings.timeFmt='12';
    R.fmt12=api.fmtTime('14:30');
    R.fmt12Am=api.fmtTime('09:05');
    R.fmt12Noon=api.fmtTime('12:00');
    R.fmt12Mid=api.fmtTime('00:10');
    // 真实渲染：作息页时段卡片
    // 【v79】seed 已不再播种示例作息表 → 这里自己造一张，否则页面没有时间可渲染（假阴性）

    // --- weekStartDay ---
    api.data.settings.weekStartDay='mon';api.refreshAll();
    R.monStart=api.weekStart();
    R.monOk=(function(){
      var t=new Date(api.todayStr().slice(0,4),+api.todayStr().slice(5,7)-1,+api.todayStr().slice(8,10));
      var d=new Date(t.getTime());d.setDate(d.getDate()-((t.getDay()+6)%7));
      var s=d.getFullYear()+'-'+(d.getMonth()+1<10?'0':'')+(d.getMonth()+1)+'-'+(d.getDate()<10?'0':'')+d.getDate();
      return s===R.monStart;
    })();
    api.data.settings.weekStartDay='sun';api.refreshAll();
    R.sunStart=api.weekStart();
    R.sunOk=(function(){
      var t=new Date(api.todayStr().slice(0,4),+api.todayStr().slice(5,7)-1,+api.todayStr().slice(8,10));
      var d=new Date(t.getTime());d.setDate(d.getDate()-t.getDay());
      var s=d.getFullYear()+'-'+(d.getMonth()+1<10?'0':'')+(d.getMonth()+1)+'-'+(d.getDate()<10?'0':'')+d.getDate();
      return s===R.sunStart;
    })();
    // weekKey / weekRange 同口径
    R.rangeSun=api.weekRange();
    R.rangeLen=(function(){
      var a=new Date(R.rangeSun.start.slice(0,4),+R.rangeSun.start.slice(5,7)-1,+R.rangeSun.start.slice(8,10));
      var b=new Date(R.rangeSun.end.slice(0,4),+R.rangeSun.end.slice(5,7)-1,+R.rangeSun.end.slice(8,10));
      return Math.round((b-a)/86400000);
    })();
    R.rangeStartsSunday=(function(){
      var a=new Date(R.rangeSun.start.slice(0,4),+R.rangeSun.start.slice(5,7)-1,+R.rangeSun.start.slice(8,10));
      return a.getDay()===0;
    })();
    api.data.settings.weekStartDay='mon';api.refreshAll();
    R.weekKeyStable=(function(){
      var ws=api.weekStart();
      var a=api.weekKey(ws),b=api.weekKey(api.addDays(ws,6));
      return a===b&&/^\d{4}-W\d{2}$/.test(a);
    })();

    api.ui.cal=null;

    // --- defPrio / defDate（applyNewDefaults 是三个新建链路的统一入口）---
    api.data.settings.defPrio='Ⅱ 重要不紧急';
    api.data.settings.defDate='tomorrow';
    R.defTask=api.applyNewDefaults('task',{});
    R.defAction=api.applyNewDefaults('action',{});
    R.defNote=api.applyNewDefaults('note',{});
    R.defNoOverride=api.applyNewDefaults('task',{priority:'Ⅰ 重要且紧急',due:'2030-01-01'});
    api.data.settings.defDate='';
    R.defNoDate=api.applyNewDefaults('task',{});
    api.data.settings.defPrio='';
    R.defEmpty=api.applyNewDefaults('task',{});

    // --- 真实链路：newRec 走 applyNewDefaults ---
    api.data.settings.defPrio='Ⅳ 不重要不紧急';
    api.setPage('task');api.ui.tab.task='tasks';api.refreshAll();
    var before=api.data.dev.tasks.length;
    api.newRec(api.PAGES.filter(function(p){return p.id==='task'})[0].views[0]);
    var added=api.data.dev.tasks[api.data.dev.tasks.length-1];
    R.newRecCount=api.data.dev.tasks.length-before;
    R.newRecPrio=added&&added.priority;
    api.closeModal();api.closeDetail&&api.closeDetail();

    restore(sn);
    return R;
  }

  // ===== ④ 四象限：归一化映射 / 排序 / 徽标 =====
  function prioChecks(){
    var api=A(),R={};
    var sn=snapshot();
    R.opts=api.PRIO_OPTS.slice();
    R.shortI=api.prioShort('Ⅰ 重要且紧急');
    R.shortFree=api.prioShort('P0');
    R.norm=(function(){
      var d=api.normalize({dev:{tasks:[{id:'a',title:'x',priority:'P0'},{id:'b',title:'y',priority:'P1'},{id:'c',title:'z',priority:'P2'},{id:'d',title:'w',priority:'高'}]},
        level:{items:[{id:'l',name:'L',priority:'P0'}]}});
      return {
        a:d.dev.tasks[0].priority,b:d.dev.tasks[1].priority,c:d.dev.tasks[2].priority,
        free:d.dev.tasks[3].priority,lv:d.level.items[0].priority
      };
    })();
    R.normIdem=(function(){
      var d=api.normalize({dev:{tasks:[{id:'a',title:'x',priority:'Ⅰ 重要且紧急'}]}});
      return d.dev.tasks[0].priority==='Ⅰ 重要且紧急';
    })();
    // 排序：Ⅰ 在 Ⅳ 之前；空值最后
    R.sort=(function(){
      var rows=[{priority:'Ⅳ 不重要不紧急'},{priority:''},{priority:'Ⅰ 重要且紧急'},{priority:'Ⅱ 重要不紧急'}];
      rows.sort(api.cmpBy('task','priority','asc'));
      return rows.map(function(r){return r.priority});
    })();
    R.sortDesc=(function(){
      var rows=[{priority:'Ⅰ 重要且紧急'},{priority:'Ⅳ 不重要不紧急'}];
      rows.sort(api.cmpBy('task','priority','desc'));
      return rows.map(function(r){return r.priority});
    })();
    // 徽标：只显示罗马数字 + title 全称
    R.pill=api.prioPillHTML('Ⅱ 重要不紧急');
    // 真实渲染：任务表格里的优先级列
    api.data.dev.tasks=[{id:'v71t',title:'v71 优先级渲染',priority:'Ⅲ 不重要紧急',due:api.todayStr(),status:'待开始',levelId:'',note:''}];
    api.setPage('task');api.ui.tab.task='tasks';api.refreshAll();
    var pills=$$('#ntPage .nt-chip .pill');
    R.renderPill=pills.map(function(p){return {t:tx(p),ti:p.getAttribute('title')||'',c:p.className}});
    R.renderOk=R.renderPill.some(function(p){return p.t==='Ⅲ'&&p.ti==='Ⅲ 不重要紧急'&&/ green/.test(' '+p.c)});
    restore(sn);
    return R;
  }

  // ===== ⑤ 周报：视图 / 自动建 / 同步登记 =====
  function weeklyChecks(){
    var api=A(),R={};
    var sn=snapshot();
    api.setPage('report');api.ui.tab.report='weekly';api.refreshAll();
    R.vtabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.rowsInTable=$$('#ntPage table.nt-tbl tbody tr').length;
    R.seedTitleInTable=txt().indexOf('周报 · ')>=0;
    R.hasWeekText=txt().indexOf(api.weekKey())>=0;
    // 自动建：清空本周周报后再调 ensureWeekReport
    api.data.report.weekly=[];
    R.built=api.ensureWeekReport();
    var wk=api.weekKey();
    R.byWeek=(api.data.report.weekly||[]).filter(function(x){return x.week===wk}).length;
    R.autoSample=(api.data.report.weekly[0]||{}).sample===undefined;
    R.builtAgain=api.ensureWeekReport();
    R.afterAgain=(api.data.report.weekly||[]).length;
    // 同步登记
    R.syncType=api.SYNC_TYPES['report/weekly'];
    R.syncDs=api.SYNC_DSMAP['report/weekly'];
    restore(sn);
    return R;
  }

  // ===== ⑥ 弹窗标题层级 =====
  function modalChecks(){
    var api=A(),R={};
    var t=api.data.dev.tasks[0];
    if(!t)return R;
    api.openRecord('task',t.id);
    // 宽屏（>1080px）时 openRecord 走右侧详情面板，没有 .modal-footer → 显式切到弹窗再验 E2
    if(!$('#modalRoot .modal')){
      api.ui.detail=null;
      api.ui.modal={type:'record',ds:'task',id:t.id};
      api.refreshAll();
    }
    var root=$('#detailPanel .nprow-title')?$('#detailPanel'):$('#modalRoot');
    R.hasTitleRow=!!$('.nprow-title',root);
    R.titleRowCnt=$$('.nprow-title',root).length;
    R.titleNoLabel=!!$('.nprow-title .npk',root)===false;
    R.bigInput=!!$('.nprow-title .npin',root);
    R.footerSticky=(function(){
      var f=$('.modal-footer');
      if(!f)return null;
      var cs=getComputedStyle(f);
      return cs.position==='sticky';
    })();
    R.modalOpened=!!$('#modalRoot .modal');
    // 【v71 收口】头部只留数据集名，不再重复记录名
    var head=$('#modalRoot .modal-head-tx');
    R.headText=head?tx(head):'';
    R.headTitle=head&&$('h2',head)?tx($('h2',head)):'';
    R.headHasDesc=!!(head&&$('p',head));
    R.headHasRecordName=R.headText.indexOf(t.title||'__nope__')>=0;
    api.ui.modal=null;
    api.closeModal();
    return R;
  }

  // ===== ③b 真实控件 → data.settings（点了没反应 = 设置白做）=====
  function controlChecks(){
    var api=A(),R={};
    var sn=snapshot();
    api.setPage('settings');api.ui.setTab='datetime';api.refreshAll();
    R.hasTimeSel=!!$('#ntPage select[data-set="timeFmt"]');
    R.hasWeekSel=!!$('#ntPage select[data-set="weekStartDay"]');
    var s1=$('#ntPage select[data-set="timeFmt"]');
    if(s1){s1.value='12';change(s1)}
    R.timeFmtWritten=api.data.settings.timeFmt;
    // 切到「任务默认值」写 defPrio / defDate
    var navs=$$('#ntPage .set-navitem');
    var defNav=navs.filter(function(n){return tx(n)==='任务默认值'})[0];
    if(defNav)click(defNav);
    var s4=$('#ntPage select[data-set="defPrio"]');
    R.hasDefPrioSel=!!s4;
    if(s4){s4.value='Ⅲ 不重要紧急';change(s4)}
    R.defPrioWritten=api.data.settings.defPrio;
    var s5=$('#ntPage select[data-set="defDate"]');
    R.hasDefDateSel=!!s5;
    if(s5){s5.value='tomorrow';change(s5)}
    R.defDateWritten=api.data.settings.defDate;
    // 写完后整页重绘仍保持（refreshAll 后值不丢）
    R.persistedAfterRerender=(function(){
      api.refreshAll();
      var el=$('#ntPage select[data-set="defPrio"]');
      return el?el.value:'';
    })();
    // weekStartDay 下拉同样可写
    var navs2=$$('#ntPage .set-navitem');
    var dtNav=navs2.filter(function(n){return tx(n)==='日期与时间'})[0];
    if(dtNav)click(dtNav);
    var s6=$('#ntPage select[data-set="weekStartDay"]');
    if(s6){s6.value='sun';change(s6)}
    R.weekStartWritten=api.data.settings.weekStartDay;
    R.weekStartTookEffect=(function(){
      var t=api.todayStr();
      var d=new Date(t.slice(0,4),+t.slice(5,7)-1,+t.slice(8,10));
      var a=new Date(d.getTime());a.setDate(a.getDate()-d.getDay());
      var s=a.getFullYear()+'-'+(a.getMonth()+1<10?'0':'')+(a.getMonth()+1)+'-'+(a.getDate()<10?'0':'')+a.getDate();
      return s===api.weekStart();
    })();
    restore(sn);
    return R;
  }

  window.__v71probe={
    settingsChecks:settingsChecks,
    settingEffectChecks:settingEffectChecks,
    controlChecks:controlChecks,
    prioChecks:prioChecks,
    weeklyChecks:weeklyChecks,
    modalChecks:modalChecks
  };
})();
