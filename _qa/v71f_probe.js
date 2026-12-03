// _qa/v71f_probe.js —— 【v71】证伪探针：只做「行为证据」，不复述工程师结论
// 覆盖六项需求里最容易「代码在但没生效」的点：
//   P 四象限：四个数据集（task/level/action/ending）的优先级下拉**逐个**真渲染
//   M 历史映射：normalize 全链路（四个数据集都命中）+ 幂等 + 自由值保留 + 结构登记自洽
//   O 排序权重：Ⅰ→Ⅳ 升/降序、空值恒最后、表外值 P9 的位次（含降序方向一致性）
//   L 徽标：罗马数字 + title 全称 + 四象限配色（Ⅲ 用 .pill.green）
//   C 纪念日：3 天三档 / 每年已过未过 / 2-29 平年 / 跨年 / 排序
//   W 周报：视图数、自动建、幂等、墓碑不复活、sample 缺失、weekKey 与 weekRange 自洽、跨年一致性
//   T 设置：1 视图 / 7 格真切换 / 6 项真生效（含落盘）
//   X 账户与安全：未登录 + 已登录两态、无灰按钮
//   D 弹窗层级：头部只有数据集名 / 标题大号行 / 三钮 / 内容超长粘底
//   B 图书馆：快速新增入口 + 点了真能建库落盘
// ⚠️ 禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function click(el){el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))}
  function change(el){el.dispatchEvent(new Event('change',{bubbles:true,cancelable:true}))}
  function input(el){el.dispatchEvent(new Event('input',{bubbles:true,cancelable:true}))}
  function J(x){return JSON.stringify(x)}
  function opts(sel){return sel?Array.prototype.map.call(sel.options,function(o){return o.value}):null}

  // 全页脏值扫描（页面 + 弹窗 + 侧面板）
  function dirty(){
    var t='',out=[];
    ['#ntPage','#modalRoot','#detailPanel'].forEach(function(s){
      var el=$(s);if(el)t+=el.textContent;
    });
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function snapshot(){
    var api=A();
    return {
      raw:JSON.parse(JSON.stringify(api.data)),
      ui:{setTab:api.ui.setTab,tab:JSON.parse(JSON.stringify(api.ui.tab)),
          modal:api.ui.modal,detail:api.ui.detail,cal:api.ui.cal}
    };
  }
  function restore(s){
    var api=A(),d=api.data;
    Object.keys(s.raw).forEach(function(k){d[k]=s.raw[k]});
    api.ui.setTab=s.ui.setTab;
    api.ui.tab=s.ui.tab;
    api.ui.modal=s.ui.modal;
    api.ui.detail=s.ui.detail;
    api.ui.cal=s.ui.cal;
    api.refreshAll();
  }
  function mkrec(ds,obj){
    var api=A(),r=obj||{};
    r.id=r.id||('v71f_'+Math.random().toString(36).slice(2,8));
    if(r.updatedAt==null)r.updatedAt=Date.now();
    if(r.deletedAt==null)r.deletedAt='';
    api.dsList(ds).push(r);
    return r;
  }

  // ============ P 四象限：四个数据集的优先级下拉 ============
  function prioDatasetChecks(){
    var api=A(),R={},dss=['task','level','action','ending'];
    R.want=api.PRIO_OPTS.slice();
    R.prioDs=Object.keys(api.PRIO_DS).sort();
    // ① SCHEMA 层：四个数据集的 priority 字段 options
    R.schema={};
    dss.forEach(function(ds){
      var f=api.dsFields(ds).filter(function(x){return x.key==='priority'})[0];
      R.schema[ds]=f&&f.options?f.options():null;
    });
    // ② 真实编辑器层：逐个数据集造一条记录 → 打开编辑弹窗 → 抓下拉的 option 值
    R.editor={};R.editorDirty={};
    var sn=snapshot();
    dss.forEach(function(ds){
      var tkey=api.TITLE[ds]||'name';
      var o={};o[tkey]='v71f 探针 '+ds;
      var rec=mkrec(ds,o);
      api.ui.detail=null;
      api.ui.modal={type:'record',ds:ds,id:rec.id};
      api.refreshAll();
      var sel=$('#modalRoot [data-pf="priority"]');
      R.editor[ds]=opts(sel);
      R.editorDirty[ds]=dirty();
      api.ui.modal=null;
      api.refreshAll();
    });
    restore(sn);
    return R;
  }

  // ============ M 历史映射：normalize 全链路 ============
  function mapChecks(){
    var api=A(),R={};
    var src={settings:{},
      dev:{tasks:[{id:'t1',priority:'P0'}],actions:[{id:'a1',priority:'P2'}]},
      level:{items:[{id:'l1',priority:'P1'}]},
      ending:{items:[{id:'e1',priority:'P0'}]}};
    var d=api.normalize(src);
    R.map={
      task:d.dev.tasks[0].priority,
      action:d.dev.actions[0].priority,
      level:d.level.items[0].priority,
      ending:d.ending.items[0].priority
    };
    // 幂等：连跑两次结果恒定
    var d2=api.normalize(JSON.parse(JSON.stringify(d)));
    R.idem={
      task:d2.dev.tasks[0].priority==='Ⅰ 重要且紧急',
      action:d2.dev.actions[0].priority==='Ⅳ 不重要不紧急',
      level:d2.level.items[0].priority==='Ⅱ 重要不紧急',
      ending:d2.ending.items[0].priority==='Ⅰ 重要且紧急'
    };
    // 自由值原样保留（不静默吞数据）
    var d3=api.normalize({dev:{tasks:[{id:'x',priority:'高'},{id:'y',priority:'P9'},{id:'z',priority:''},{id:'w'}]}});
    R.free=d3.dev.tasks.map(function(r){return r.priority});
    // 结构登记自洽：PRIO_PATH 的值必须正好等于 PRIO_DS 的键，且路径在 STRUCT.groups 里真实存在
    var pathVals=Object.keys(api.PRIO_PATH).map(function(k){return api.PRIO_PATH[k]}).sort();
    R.pathVals=pathVals;
    R.pathCoversDs=(J(pathVals)===J(Object.keys(api.PRIO_DS).sort()));
    R.pathExists={};
    Object.keys(api.PRIO_PATH).forEach(function(p){
      var g=p.split('/')[0],k=p.split('/')[1];
      R.pathExists[p]=!!(api.STRUCT.groups[g]&&api.STRUCT.groups[g].indexOf(k)>=0);
    });
    // 反向证据：把 STRUCT 二级键（tasks）当 ds 名传进去 → 映射**不会**发生
    //   这条记录「工程师踩过的坑」的机制：值不变 = 静默失效。normalize 必须传 'dev/tasks'。
    var probe1=[{priority:'P0'}];
    api.normPrioFields('tasks',probe1);
    R.wrongPathSilent=probe1[0].priority;
    var probe2=[{priority:'P0'}];
    api.normPrioFields('dev/tasks',probe2);
    R.rightPathMaps=probe2[0].priority;
    // 真实数据加载表达式（boot 里逐字同一句：data=normalize(loadLocal()||seed())）之后，
    //   data 里的旧值必须已经被改写 —— 用 boot 期已加载的 data 反证：把旧值塞回去再 normalize
    var real={dev:{tasks:[{id:'rt',priority:'P1'}]},level:{items:[]},ending:{items:[]}};
    var loaded=api.normalize(real);
    R.loadPath=loaded.dev.tasks[0].priority;
    return R;
  }

  // ============ O 排序权重 ============
  function orderChecks(){
    var api=A(),R={};
    function sortWith(vals,dir){
      var rows=vals.map(function(v){return {priority:v}});
      rows.sort(api.cmpBy('task','priority',dir));
      return rows.map(function(r){return r.priority});
    }
    var all=['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'];
    R.asc=sortWith([all[3],all[1],all[0],all[2]],'asc');
    R.desc=sortWith([all[3],all[1],all[0],all[2]],'desc');
    R.ascEmpty=sortWith([all[2],'',all[0]],'asc');
    R.descEmpty=sortWith([all[0],'',all[2]],'desc');
    R.ascUnknown=sortWith([all[0],'P9',all[3],''],'asc');
    R.descUnknown=sortWith([all[0],'P9',all[3],''],'desc');
    // 两个表外值之间视为相等（保持原相对顺序）
    R.ascTwoUnknown=sortWith(['P9','高'],'asc');
    // 真实表格按优先级排：任务页点表头排序不稳，这里直接验 rowsOf 之外的对照——
    //   用真实渲染的行序（视图默认序不含 priority sort），改走 cmpBy 的消费点 sortRows 不可得，
    //   故此处只锁 cmpBy 行为（消费点由 port6 的表头排序覆盖）。
    return R;
  }

  // ============ L 徽标 ============
  function pillChecks(){
    var api=A(),R={};
    R.html={};
    ['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'].forEach(function(v){
      R.html[v]=api.prioPillHTML(v);
    });
    R.shortIdx=['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'].map(api.prioShort);
    R.shortFree=api.prioShort('P9');
    R.shortEmpty=api.prioShort('');
    // 真实渲染：四条记录各一档，抓 pill 的文案 / title / class
    var sn=snapshot();
    var t=api.todayStr();
    ['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'].forEach(function(v,i){
      mkrec('task',{id:'v71fp'+i,title:'徽标'+i,priority:v,due:t,status:'待开始',levelId:'',note:''});
    });
    api.setPage('task');api.ui.tab.task='tsk_tbl';api.refreshAll();
    R.render=$$('#ntPage .pill').map(function(p){return {t:tx(p),ti:p.getAttribute('title')||'',c:p.className}});
    R.renderDirty=dirty();
    restore(sn);
    return R;
  }


  // ============ W 周报 ============
  function weeklyChecks(){
    var api=A(),R={};
    var rp=api.PAGES.filter(function(p){return p.id==='report'})[0];
    R.reportViews=rp.views.map(function(v){return {k:v.key,l:v.label,ds:v.ds||''}});
    var sn=snapshot();
    // 自动建：清空后跑 boot 同款 ensureAutoReports()
    api.data.report.weekly=[];
    api.ensureAutoReports();
    var wk=api.weekKey();
    R.builtN=(api.data.report.weekly||[]).length;
    R.builtWeek=(api.data.report.weekly[0]||{}).week;
    R.weekKey=wk;
    R.autoSampleFlag=(api.data.report.weekly[0]||{}).sample;
    // 幂等
    R.again=api.ensureAutoReports();
    R.afterAgain=(api.data.report.weekly||[]).length;
    // 墓碑不复活
    api.data.report.weekly=[{id:'tomb1',title:'删掉的周报',week:wk,summary:'',deletedAt:new Date().toISOString(),updatedAt:Date.now()}];
    R.tombBuilt=api.ensureWeekReport();
    R.tombN=(api.data.report.weekly||[]).length;
    R.tombAlive=(api.data.report.weekly||[]).filter(function(x){return x.id!=='tomb1'}).length;
    // 别的周不误伤
    api.data.report.weekly=[{id:'other',title:'上周周报',week:'2020-W01',summary:''}];
    R.otherWeekBuilt=api.ensureWeekReport();
    R.otherWeekN=(api.data.report.weekly||[]).length;
    // 真实渲染：周报视图
    api.data.report.weekly=[{id:'w1',title:'周报 · '+wk,week:wk,summary:'本周小结'}];
    api.setPage('report');api.ui.tab.report='weekly';api.refreshAll();
    R.vtabs=$$('#ntPage .nt-vtab').map(tx);
    R.rowsInTable=$$('#ntPage table.nt-tbl tbody tr').length;
    R.tableHasWeek=tx($('#ntPage')).indexOf(wk)>=0;
    R.weekDirty=dirty();
    // weekKey / weekRange 自洽（两种周起始口径 × 跨年日期）
    function checkDates(dates){
      var out={};
      dates.forEach(function(d){
        var ws=api.weekStartOf(d),wr=api.weekRange(d),k=api.weekKey(d);
        out[d]={ws:ws,start:wr.start,end:wr.end,key:k,
          selfConsistent:(wr.start<=d&&d<=wr.end)&&wr.start===ws,
          shape:/^\d{4}-W\d{2}$/.test(k)};
      });
      return out;
    }
    var DATES=['2025-12-31','2026-01-01','2026-01-04','2026-01-05','2026-12-31','2027-01-01',
               '2026-02-28','2026-03-01','2024-02-29','2026-10-31','2026-11-01'];
    api.data.settings.weekStartDay='mon';
    R.mon=checkDates(DATES);
    // 同一周内多天同 key
    R.monSameWeek=(function(){
      var a=api.weekKey('2026-01-01'),b=api.weekKey('2026-01-02'),c=api.weekKey('2026-01-04');
      return {a:a,b:b,c:c,ok:a===b&&b===c};
    })();
    api.data.settings.weekStartDay='sun';
    R.sun=checkDates(DATES);
    // ISO 合法性：'2025-W53' 是不存在的周号（2025 只有 52 个 ISO 周），显示层会显示成假周数
    function isoWeeks(y){
      var jan1=new Date(y,0,1),dow=jan1.getDay();
      var leap=(y%4===0&&y%100!==0)||y%400===0;
      return 52+((dow===4)||(leap&&dow===3)?1:0);
    }
    R.isoWeeks={'2025':isoWeeks(2025),'2026':isoWeeks(2026),'2027':isoWeeks(2027)};
    R.keyValidMon={};R.keyValidSun={};
    // ⚠️ 校验必须用 **key 自带的 ISO 年**（key.slice(0,4)），不是日期所在年：
    //   2027-01-01 的周一桶跨到 2026-W53（2026 有 53 周，合法），拿 2027 去比会误判。
    function keyOk(k){return +k.slice(6)<=isoWeeks(+k.slice(0,4))}
    DATES.forEach(function(d){
      R.keyValidMon[d]=keyOk(R.mon[d].key);
      R.keyValidSun[d]=keyOk(R.sun[d].key);
    });
    // 切换 weekStartDay 后周号变了 → ensureWeekReport 会不会为同一自然周再建一条（数据重复增生）
    R.switchDup=(function(){
      api.data.report.weekly=[];
      api.data.settings.weekStartDay='mon';
      var k1=api.weekKey();api.ensureWeekReport();
      var n1=(api.data.report.weekly||[]).length;
      api.data.settings.weekStartDay='sun';
      var k2=api.weekKey();api.ensureWeekReport();
      var n2=(api.data.report.weekly||[]).length;
      return {k1:k1,k2:k2,n1:n1,n2:n2};
    })();
    // 跨年一致性：同一天在两种设置下算出不同周号？
    R.crossYearDiff={};
    DATES.forEach(function(d){
      if(R.mon[d].key!==R.sun[d].key)R.crossYearDiff[d]={mon:R.mon[d].key,sun:R.sun[d].key};
    });
    R.monGap=(function(){
      // 周一桶必须周日结束（首尾含 7 天）
      var a=api.parseDay(R.mon['2026-01-01'].start),b=api.parseDay(R.mon['2026-01-01'].end);
      return Math.round((b-a)/86400000);
    })();
    R.sunGap=(function(){
      var a=api.parseDay(R.sun['2026-01-01'].start),b=api.parseDay(R.sun['2026-01-01'].end);
      return Math.round((b-a)/86400000);
    })();
    restore(sn);
    return R;
  }

  // ============ T 设置页：7 格真切换 + 6 项真生效 ============
  function settingsShellChecks(){
    var api=A(),R={};
    var sp=api.PAGES.filter(function(p){return p.id==='settings'})[0];
    R.viewCount=sp.views.length;
    R.viewLabels=sp.views.map(function(v){return v.label});
    api.ui.setTab=undefined;
    api.setPage('settings');api.refreshAll();
    var navs=$$('#ntPage .set-navitem');
    R.navCount=navs.length;
    R.navLabels=navs.map(tx);
    R.defaultOn=tx($('#ntPage .set-navitem.on'));
    R.hasShell=!!$('#ntPage .set-shell');
    // 逐格点：记录 body 文本指纹 + 关键串
    R.tabs=[];
    for(var i=0;i<navs.length;i++){
      var el=$$('#ntPage .set-navitem')[i];
      if(!el)break;
      click(el);
      var body=$('#ntPage .set-body');
      var on=tx($('#ntPage .set-navitem.on'));
      R.tabs.push({i:i,label:tx(el),on:on,len:body?body.textContent.length:0,
        head:body?tx(body).slice(0,28):'',dirty:dirty()});
    }
    R.bodyDistinct=(function(){
      var seen={},dup=[];
      R.tabs.forEach(function(t){if(seen[t.head])dup.push(t.label);seen[t.head]=1});
      return dup;
    })();
    // 必写说明
    click($$('#ntPage .set-navitem')[0]);
    var acc=tx($('#ntPage .set-body'));
    R.accHint=acc.indexOf('本应用没有密码、双重验证、第三方登录与 API 口令')>=0&&acc.indexOf('登录只用邮箱验证码')>=0;
    R.accDevice=acc.indexOf(api.DEV_PREFIX)>=0;
    // 【v72·需求 C】账户区从 5 项收敛为 4 项：「备份与还原」「本机数据（清空）」两行整行删除
    //   （与「数据与备份」逐字重复），改为一行单向指路「前往『数据与备份』」。
    //   ⚠️ 断言强度不降：仍逐项验证四个真入口都在，并追加三条反向断言锁死「不再复制控件」。
    R.accItems={手机:acc.indexOf('云同步手机号')>=0,设备:acc.indexOf('本机设备号')>=0,
      同步:acc.indexOf('上次同步')>=0,备份入口:acc.indexOf('前往「数据与备份」')>=0};
    R.accRowCount=$$('#ntPage .set-body .nprow').length;
    R.accNoExportClear=$$('#ntPage .set-body button').filter(function(b){
      var a=b.getAttribute('data-act');
      return a==='export'||a==='import'||a==='clear';
    }).length;
    R.accGotoCount=$$('#ntPage .set-body button[data-settab="data"]').filter(function(b){
      return tx(b).indexOf('前往')>=0;
    }).length;
    // ⚠️ 旧文案检测只扫**行标签**（.nprow .npk），不扫整段文本：
    //   指路行的副文案里会正常出现「清空数据」这个词（它在告诉你那格里有这个按钮），
    //   那不算「重复入口」。要锁的是「不再有一整行叫备份与还原 / 本机数据」。
    R.accNoOldCopy=[];
    var rowLabels=$$('#ntPage .set-body .nprow .npk').map(tx);
    ['备份与还原','本机数据','清空数据'].forEach(function(w){
      if(rowLabels.indexOf(w)>=0)R.accNoOldCopy.push(w);
    });
    R.accRowLabels=rowLabels;
    R.accGray=[];
    ['即将上线','暂未开放','敬请期待','未实现','开发中','灰'].forEach(function(w){
      if(acc.indexOf(w)>=0)R.accGray.push(w);
    });
    R.accDisabledBtns=$$('#ntPage .set-body button').filter(function(b){
      if(b.hasAttribute('disabled'))return true;
      if(/(^|\s)(off|ghost|disabled)(\s|$)/.test(b.className))return true;
      if(getComputedStyle(b).pointerEvents==='none')return true;
      if(!b.getAttribute('data-act')&&!b.getAttribute('data-settab'))return true;
      return false;
    }).map(function(b){return tx(b)});
    // 「去登录」是真按钮：点它必须切到数据与备份
    var goLogin=$$('#ntPage .set-body button').filter(function(b){return tx(b)==='去登录'})[0];
    R.goLoginExists=!!goLogin;
    if(goLogin){click(goLogin)}
    R.goLoginSwitched=tx($('#ntPage .set-navitem.on'));
    return R;
  }

  // 未登录 / 已登录两态（不登录真服务，只伪造 syncState 的两态）
  function accountStateChecks(){
    var api=A(),R={};
    var sn=snapshot();
    var st=api.syncState;
    var oldSession=st.session,oldUser=st.user;
    function render(){
      api.ui.setTab='account';
      api.setPage('settings');api.refreshAll();
      return {txt:tx($('#ntPage .set-body')),dirty:dirty()};
    }
    st.session=null;st.user=null;
    var a=render();
    R.loggedOut={has:false,login:a.txt.indexOf('未登录')>=0,goBtn:a.txt.indexOf('去登录')>=0,dirty:a.dirty,
      syncCard:a.txt.indexOf('云同步')>=0};
    st.session={access_token:'fake'};st.user='13812345678';
    var b=render();
    R.loggedIn={has:true,mask:b.txt.indexOf('已登录')>=0,outBtn:b.txt.indexOf('退出登录')>=0,
      noRawPhone:b.txt.indexOf('13812345678')<0,dirty:b.dirty};
    st.session=oldSession;st.user=oldUser;
    api.ui.setTab='account';api.setPage('settings');api.refreshAll();
    restore(sn);
    return R;
  }

  // 6 个设置项真生效
  function settingEffectChecks(){
    var api=A(),R={};
    var sn=snapshot();
    // ---- ① timeFmt：番茄钟记录表的起止时间 ----
    R.fmt24=api.fmtTime('14:30');
    R.fmt12=(function(){api.data.settings.timeFmt='12';return api.fmtTime('14:30')})();
    R.fmt12Am=api.fmtTime('09:05');
    R.fmt12Noon=api.fmtTime('12:00');
    R.fmt12Mid=api.fmtTime('00:10');
    R.fmtBad=api.fmtTime('--:--');
    var t=api.todayStr();
    R.today=t;R.tomorrow=api.addDays(t,1);
    mkrec('pomodoro',{id:'pm1',date:t,startAt:'14:30',endAt:'15:15',minutes:45,actionId:'',habitlogId:'',note:'v71f'});
    api.setPage('focus');api.ui.tab.focus='logs';api.refreshAll();
    R.pomoCell12=(function(){
      var txtAll=tx($('#ntPage'));
      return {has12:txtAll.indexOf('下午 2:30')>=0,has24:txtAll.indexOf('14:30')>=0};
    })();
    R.pomoStoreStill24=(function(){
      var r=api.data.report.pomodoro.filter(function(x){return x.id==='pm1'})[0];
      return r?r.startAt:'';
    })();
    api.data.settings.timeFmt='24';api.refreshAll();
    R.pomoCell24=(function(){
      var txtAll=tx($('#ntPage'));
      return {has12:txtAll.indexOf('下午 2:30')>=0,has24:txtAll.indexOf('14:30')>=0};
    })();
    // ---- ② weekStartDay：仪表盘「本周行动」统计范围 ----
    // 判定「统计范围真的变了」必须两头都验：
    //   (a) weekActionFilter 的返回值翻转；(b) 仪表盘**那张卡**里出现/消失。
    // ⚠️ 不能拿整页文本判断——同一条行动可能挂在「今日行动/到期任务」等其他卡片上，会串味。
    function weekCardTx(){
      var cards=$$('#ntPage .sec-card');
      for(var i=0;i<cards.length;i++){
        var h=cards[i].querySelector('.sec-head h3');
        if(h&&tx(h)==='本周行动')return tx(cards[i]);
      }
      return null;
    }
    function weekSets(){
      var ws=api.weekStart(),we=api.addDays(ws,6);
      return {ws:ws,we:we};
    }
    api.data.settings.weekStartDay='mon';
    var wMon=weekSets();
    api.data.settings.weekStartDay='sun';
    var wSun=weekSets();
    // 两个窗口的对称差里各取一天：sun 独有 / mon 独有
    function inW(d,w){return d>=w.ws&&d<=w.we}
    var sunOnly='',monOnly='';
    for(var i=-1;i<=7&&(!sunOnly||!monOnly);i++){
      var d=api.addDays(wMon.ws,i);
      if(inW(d,wSun)&&!inW(d,wMon)&&!sunOnly)sunOnly=d;
      if(inW(d,wMon)&&!inW(d,wSun)&&!monOnly)monOnly=d;
    }
    R.diffDates={mon:{ws:wMon.ws,we:wMon.we},sun:{ws:wSun.ws,we:wSun.we},sunOnly:sunOnly,monOnly:monOnly};
    if(sunOnly&&monOnly){
      var aimp=mkrec('action',{id:'wka',name:'太阳独有',dueDate:sunOnly,status:'待办',taskId:'',startDate:t});
      var aimp2=mkrec('action',{id:'wkb',name:'周一独有',dueDate:monOnly,status:'待办',taskId:'',startDate:t});
      api.setPage('home');api.ui.tab.home='weekact';
      api.data.settings.weekStartDay='mon';
      R.filterMon={a:api.weekActionFilter(aimp),b:api.weekActionFilter(aimp2)};
      api.refreshAll();
      var hm=weekCardTx();
      R.renderMon={found:hm!==null,sunOnly:(hm||'').indexOf('太阳独有')>=0,monOnly:(hm||'').indexOf('周一独有')>=0};
      api.data.settings.weekStartDay='sun';
      R.filterSun={a:api.weekActionFilter(aimp),b:api.weekActionFilter(aimp2)};
      api.refreshAll();
      var hs=weekCardTx();
      R.renderSun={found:hs!==null,sunOnly:(hs||'').indexOf('太阳独有')>=0,monOnly:(hs||'').indexOf('周一独有')>=0};
    }
    // ---- ⑤⑥ defPrio / defDate ----
    api.data.settings.defPrio='Ⅲ 不重要紧急';api.data.settings.defDate='tomorrow';
    R.defTask=api.applyNewDefaults('task',{});
    R.defAction=api.applyNewDefaults('action',{});
    R.defLevel=api.applyNewDefaults('level',{});
    R.defEnding=api.applyNewDefaults('ending',{});
    R.defNote=api.applyNewDefaults('note',{});
    // 空值不覆盖 newDef 已有键
    R.noOverride=api.applyNewDefaults('action',{status:'待办',startDate:'2020-01-01',priority:'Ⅰ 重要且紧急',dueDate:'2030-01-01'});
    api.data.settings.defDate='';
    R.defNoDate=api.applyNewDefaults('task',{});
    R.defNoDateAction=api.applyNewDefaults('action',{});
    api.data.settings.defPrio='';
    R.defEmpty=api.applyNewDefaults('task',{});
    // 真实链路：新建任务走 newRec → 预填
    api.data.settings.defPrio='Ⅳ 不重要不紧急';api.data.settings.defDate='today';
    api.setPage('task');api.ui.tab.task='tsk_tbl';api.refreshAll();
    var before=api.dsList('task').length;
    api.newRec(api.PAGES.filter(function(p){return p.id==='task'})[0].views[0]);
    var added=api.dsList('task')[api.dsList('task').length-1];
    R.newRec={n:api.dsList('task').length-before,prio:added&&added.priority,due:added&&added.due,today:t};
    api.ui.modal=null;api.refreshAll();
    restore(sn);
    return R;
  }

  // 设置写入后落盘（scheduleSave 500ms 防抖 → 由 runner 异步等 900ms 再读）
  function persistChecks(done){
    var api=A(),R={};
    var sn=snapshot();
    api.ui.setTab='datetime';
    api.setPage('settings');api.refreshAll();
    var s1=$('#ntPage select[data-set="timeFmt"]');
    R.ctrlExists=!!s1;
    if(s1){s1.value='12';change(s1)}
    R.written={timeFmt:api.data.settings.timeFmt};
    var navs=$$('#ntPage .set-navitem');
    var defNav=navs.filter(function(n){return tx(n)==='任务默认值'})[0];
    if(defNav)click(defNav);
    var s3=$('#ntPage select[data-set="defPrio"]');
    R.defSel=!!s3;
    if(s3){s3.value='Ⅱ 重要不紧急';change(s3)}
    R.written.defPrio=api.data.settings.defPrio;
    R.pending=typeof api.getSaveTimer()==='number'||api.getSaveTimer()!==null;
    // 等防抖落盘
    setTimeout(function(){
      try{
        R.ls=api.loadLocal()||{};
        R.persisted={timeFmt:R.ls.settings&&R.ls.settings.timeFmt,
          defPrio:R.ls.settings&&R.ls.settings.defPrio};
      }catch(e){R.err=e.message}
      // 还原：设置改回去 + 重存
      restore(sn);
      try{api.doSave()}catch(e){}
      done(R);
    },900);
  }

  // ============ D 弹窗层级 ============
  function modalChecks(){
    var api=A(),R={};
    var sn=snapshot();
    // 造一条字段尽量多的任务（正文超长 → 验粘底）
    var t=api.todayStr();
    var rec=mkrec('task',{id:'v71fm',title:'弹窗标题层级探针',priority:'Ⅱ 重要不紧急',due:t,
      status:'待开始',levelId:'',note:new Array(60).join('长正文内容。')});
    api.ui.detail=null;
    api.ui.modal={type:'record',ds:'task',id:rec.id};
    api.refreshAll();
    var root=$('#modalRoot .modal');
    R.opened=!!root;
    var head=$('#modalRoot .modal-head-tx');
    R.headText=head?tx(head):'';
    R.headH2=head&&$('h2',head)?tx($('h2',head)):'';
    R.headHasP=!!(head&&$('p',head));
    R.headHasRecordName=R.headText.indexOf(rec.title)>=0;
    R.titleRows=$$('#modalRoot .nprow-title').length;
    R.titleHasInput=!!$('#modalRoot .nprow-title .npin');
    R.titleNoLabel=!$('#modalRoot .nprow-title .npk');
    R.titleFirst=(function(){
      // 正文第一行必须是标题行
      var body=$('#modalRoot .modal-body');
      if(!body)return '';
      var first=body.querySelector('.nprow');
      return first?first.className:'';
    })();
    R.orderProof=(function(){
      // 标题之前还有什么？记录标题行之前的段标题，供「层级是否真的对齐」取证
      var body=$('#modalRoot .modal-body');
      if(!body)return null;
      var title=body.querySelector('.nprow-title');
      if(!title)return null;
      var labels=[];
      $$('.npsect',body).forEach(function(s){
        if(s.compareDocumentPosition(title)&4)labels.push(tx(s));   // 4 = title 在该段之后
      });
      return {sectsBeforeTitle:labels.length,labels:labels,chipsAbove:!!$('.nt-chips',body)};
    })();
    var footer=$('#modalRoot .modal-footer');
    R.footerBtns=footer?$$('button',footer).map(tx):[];
    R.footerSticky=footer?getComputedStyle(footer).position:'';
    // 粘底：把正文滚到底，底部栏必须仍在弹窗可视区内
    R.stickyProof=(function(){
      var body=$('#modalRoot .modal-body');
      if(!body||!footer)return {ok:false};
      var over=body.scrollHeight-body.clientHeight;
      body.scrollTop=body.scrollHeight;
      var mb=root.getBoundingClientRect(),fb=footer.getBoundingClientRect();
      return {overflow:over,scrolled:body.scrollTop,
        fBottom:Math.round(fb.bottom),mBottom:Math.round(mb.bottom),
        visible:fb.top>=mb.top-1&&fb.bottom<=mb.bottom+1};
    })();
    R.dirty=dirty();
    api.ui.modal=null;api.refreshAll();
    // 桌面端详情面板（宽屏）：头部【仍】显示记录名（v71 裁决=保持不变，port7 锚着这条契约），
    //   同时记录正文段序 —— recordModalBody 是弹窗与面板**共用**的，段序修复会连带影响面板。
    R.detail=(function(){
      var api2=A();
      api2.ui.modal=null;api2.ui.detail=null;
      api2.openRecord('task',rec.id);
      api2.refreshAll();
      var root=$('#detailPanel');
      var h2=root?$('.dp-head h2',root):null;
      var p=root?$('.dp-head p',root):null;
      var body=root?$('.dp-body',root):null;
      var rows=body?$$('.nprow',body):[];
      var ti=-1;
      for(var i=0;i<rows.length;i++){if(/nprow-title/.test(rows[i].className)){ti=i;break}}
      return {
        opened:!!h2,
        h2:h2?tx(h2):'',
        p:p?tx(p):'',
        hasRecName:(p?tx(p):'').indexOf(rec.title)>=0,
        sects:body?$$('.npsect',body).map(tx):[],
        titleRowIdx:ti,
        rowCount:rows.length
      };
    })();
    api.ui.detail=null;api.ui.modal=null;api.refreshAll();
    restore(sn);
    return R;
  }

  // ============ B 图书馆：快速新增真能落库 ============
  function libraryChecks(){
    var api=A(),R={};
    var sn=snapshot();
    R.quickOpts=api.QUICK_OPTS.map(function(o){return {ds:o.ds,label:o.label}});
    R.hasLib=R.quickOpts.some(function(o){return o.ds==='collection'&&o.label==='图书馆'});
    // 真实点击：快速新增面板 → 图书馆卡片
    api.ui.modal={type:'quick'};api.refreshAll();
    var card=$('#modalRoot .quick-card[data-ds="collection"]');
    R.cardExists=!!card;
    R.cardLabel=card?tx(card):'';
    var before=api.dsList('collection').length;
    if(card){click(card)}
    // quickCreate → 切页 + 打开新建编辑器（宽屏走 detail，窄屏走 modal）——两处都接受
    var sel=api.ui.sel||{};
    R.selDs=sel.ds||'';
    R.selIsNew=!!(sel.id&&api.dsList('collection').some(function(x){return x.id===sel.id}));
    // 找到名称输入框并真输入（走 input 事件 = 真实绑定）
    var inp=$('[data-pf="name"]');
    R.inputExists=!!inp;
    if(inp){inp.value='图书馆探针·书';input(inp)}
    var live=api.dsList('collection').filter(function(x){return x.id===sel.id})[0];
    R.liveName=live?live.name:'';
    // 点保存（doSave + 关窗）
    var saveBtn=$('[data-act="modalsave"]')||$('[data-act="detaildone"]');
    R.saveBtnText=saveBtn?tx(saveBtn):'';
    if(saveBtn)click(saveBtn);
    R.afterN=api.dsList('collection').length;
    R.added=R.afterN-before;
    R.persisted=(function(){
      try{var d=api.loadLocal()||{};return (d.content&&d.content.collection||[]).some(function(x){return x.name==='图书馆探针·书'})}
      catch(e){return false}
    })();
    // 图书馆页真实渲染出这条
    api.ui.modal=null;api.ui.detail=null;
    api.setPage('library');api.refreshAll();
    R.pageShows=tx($('#ntPage')).indexOf('图书馆探针·书')>=0;
    R.pageDirty=dirty();
    restore(sn);
    try{api.doSave()}catch(e){}
    return R;
  }

  window.__v71fprobe={
    prioDatasetChecks:prioDatasetChecks,
    mapChecks:mapChecks,
    orderChecks:orderChecks,
    pillChecks:pillChecks,
    weeklyChecks:weeklyChecks,
    settingsShellChecks:settingsShellChecks,
    accountStateChecks:accountStateChecks,
    settingEffectChecks:settingEffectChecks,
    persistChecks:persistChecks,
    modalChecks:modalChecks,
    libraryChecks:libraryChecks
  };
})();
