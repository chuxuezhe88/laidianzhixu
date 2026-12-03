// _qa/vcfg_probe.js —— VIEWCFG 行为探针（注入到应用副本）
// ⚠️ 本文件内禁止出现 script 闭合标签样式的子串（会截断内联脚本块）——注释里也别写。
(function(){
  function $(s){return document.querySelector(s)}
  // 第二参root 可选：限定查询范围（分组视图必须锁定主区，见 groupRoot 注释）
  function $$(s,root){
    return Array.prototype.slice.call((root||document).querySelectorAll(s));
  }
  function A(){return window.__api}

  // 统一的安全取文本：textContent 在部分节点上可能是 null，直接 .trim() 会炸探针
  function tx(e){return e&&e.textContent?String(e.textContent).replace(/\s+/g,' ').trim():''}
  // 从真实 DOM 读当前分组结果：[{title, count, names:[...]}]
  // ⚠️ 必须锁定「主区卡片正文」这一个容器：#ntPage 里除分组列表外还有
  //    概览条overview-strip 与侧区 .page-aside（行动页侧区是「今日待打卡」miniList，
  //    内部同样是 .nt-list）。用 $$('.nt-list') 全页抓会混进侧区，读出错的桶。
  function groupRoot(){
    return $('#ntPage .page-primary .sec-body')||$('#ntPage');
  }
  function readGroups(){
    var root=groupRoot();
    if(!root)return {err:'no group root'};
    var out=[];
    // 分组视图的结构是 .gline 紧跟 .nt-list，用 gline 做锚点最准
    var gl=$$('.gline',root);
    if(gl.length){
      gl.forEach(function(g){
        var list=g.nextElementSibling;
        if(!list||!list.classList||!list.classList.contains('nt-list'))return;
        out.push(mkGroup(g,list));
      });
      return out;
    }
    // 兜底：没有 gline 时按 .nt-list 顺序读，标题取前一个兄弟
    $$('.nt-list',root).forEach(function(list){
      out.push(mkGroup(list.previousElementSibling,list));
    });
    return out;
  }
  function mkGroup(titleEl,list){
    var cur={title:tx(titleEl),count:list.children.length,names:[]};
    Array.prototype.slice.call(list.children).forEach(function(li){
      cur.names.push(tx(li.querySelector('.t')));
    });
    return cur;
  }
  // 读「主区」里按当前渲染顺序的全部行标题（排序断言专用，同样必须锁定容器）
  function readRowTitles(){
    var root=groupRoot();
    if(!root)return[];
    return $$('.nt-list .nt-li .t',root).map(tx);
  }
  // 切页+切视图+重渲染 三件套：任何 DOM 读取前必须先跑，否则读到的是上一页残留
  function goto(api,pageId,tabKey,vc){
    api.ui.page=pageId;
    if(tabKey)api.ui.tab[pageId]=tabKey;
    if(vc===null)delete api.ui.vcfg[tabKey];
    else if(vc)api.ui.vcfg[tabKey]=vc;
    api.refreshAll();
  }

  function vcfgChecks(){
    var api=A(),B=window.__qaApi2,R={};
    var page=api.PAGES.filter(function(p){return p.id==='action'})[0];
    var vw=page.views.filter(function(v){return v.key==='actions'})[0];
    R.viewFound=!!vw;
    // 造 3 条可控数据，覆盖「多值进多桶 / 空数组归未分组 / 单值」三种分桶情形。
    // ⚠️ sourceIds 的元素是 **"类型:id" 编码**（见 sourceOpts/sourceName），
    //    传裸 id 会让 groupLabel 解析不出名字（分组标题退化成原始 id）。
    var books=(api.data.content.books||[]).filter(function(x){return x&&x.id});
    var notes=(api.data.content.notes||[]).filter(function(x){return x&&x.id});
    var s1=books[0]?('book:'+books[0].id):(notes[0]?('note:'+notes[0].id):'');
    var s2=books[1]?('book:'+books[1].id):(notes[1]?('note:'+notes[1].id):'');
    R.srcVals=[s1,s2];
    var s3=s2||s1;   // 单来源记录用另一个来源，避免与 A 完全同桶
    // ---- 2026-10-11：action 的 sourceIds 字段已删，但「多值 tags 一行进多个桶」这条分桶逻辑
    // 仍必须被覆盖（MEMORY.md 五之六：bucket() 曾 5 处全漏 push(r)，症状极隐蔽）。
    // 做法：**临时**给 SCHEMA.action.fields() 挂一个探针专用 tags 字段 __tags，
    // 用它跑多值分桶，测完立即还原 SCHEMA。产品代码零改动，VCFG 白名单也不动。
    // ---- 2026-10-13：另挂一个声明了空串项（value:''）的 select 字段 __empty ——
    // 行动状态合并后全站已无字段声明空串项，「空串①＝合法选项」分支会失去动态覆盖；
    // 用探针字段把这条**通用机制**的覆盖保住（同 __tags 的手法）。
    var origFields=B.schema.action.fields;
    B.schema.action.fields=function(){
      return origFields.call(this).concat([{key:'__tags',label:'探针多值',type:'tags',
        options:function(){return[{value:'T1',label:'甲'},{value:'T2',label:'乙'}]}},
        {key:'__empty',label:'探针空值',type:'select',
        options:function(){return[{value:'',label:'空值项'},{value:'X',label:'X 项'}]}}]);
    };
    var probeT1='T1',probeT2='T2';
    var a1={id:api.uid(),name:'__A_双来源',status:'推进中',priority:'P0',__tags:[probeT1,probeT2],__empty:'',startDate:'',dueDate:'2099-12-31',note:''};
    var a2={id:api.uid(),name:'__B_无来源',status:'',priority:'',__tags:[],__empty:'X',startDate:'',dueDate:'2099-06-01',note:''};
    var a3={id:api.uid(),name:'__C_单来源',status:'暂停',priority:'P1',__tags:[probeT2],__empty:'X',startDate:'',dueDate:'2099-01-01',note:''};
    // a4 无dueDate —— 专门验「空值恒最后，且不受方向影响」
    var a4={id:api.uid(),name:'__D_无截止',status:'',priority:'P2',__tags:[],__empty:'',startDate:'',dueDate:'',note:''};
    var probe=[a1,a2,a3,a4];
    probe.forEach(function(r){api.data.dev.actions.push(r)});

    // --- 0) 默认（未配置）：应保持原行为 = 按 view.groupBy(taskId) 分组 ---
    goto(api,'action','actions',null);
    var g0=readGroups();
    R.defaultGroups=g0.map(function(x){return x.title});
    R.defaultHasTaskGroup=g0.some(function(x){return /未关联|任务/.test(x.title)});

    // --- 1) 配置条是否渲染 ---
    goto(api,'action','actions',{groupBy:'',sortBy:'',sortDir:'asc'});
    R.cfgSelects=$$('[data-vcfg]').length;            // 期望 2（分组 + 排序）
    R.cfgLabels=$$('.vcfg-lab').map(tx);
    R.groupOpts=$$('[data-vcfg="groupBy"] option').map(function(e){return e.value});
    R.sortOpts=$$('[data-vcfg="sortBy"] option').map(function(e){return e.value});
    // 候选必须从 SCHEMA 派生（R3）：name/textarea/date 不该进分组；note(textarea)不进排序
    R.optHasPriority=R.groupOpts.indexOf('priority')>=0;
    R.optHasStatus=R.groupOpts.indexOf('status')>=0;
    R.optHasTaskId=R.groupOpts.indexOf('taskId')>=0;
    R.optHasNameInGroup=R.groupOpts.indexOf('name')>=0;
    R.optHasDueDateInGroup=R.groupOpts.indexOf('dueDate')>=0;   // date 只给排序
    R.optHasDueDateInSort=R.sortOpts.indexOf('dueDate')>=0;
    R.optHasStartDateInSort=R.sortOpts.indexOf('startDate')>=0;
    R.optHasNoteInSort=R.sortOpts.indexOf('note')>=0;           // textarea 必须被排除

    // --- 2) 按多值 tags 字段分组：一条记录应进多个桶 ---
    // 用探针临时挂上的 __tags 字段（见造数段注释）；断言强度与当初按 sourceIds 时完全一致。
    goto(api,'action','actions',{groupBy:'__tags',sortBy:'',sortDir:'asc'});
    var g1=readGroups();
    R.multiGroups=g1.map(function(x){return x.title});
    var hits={};
    g1.forEach(function(x){if(x.names.indexOf('__A_双来源')>=0)hits.A=(hits.A||0)+1});
    R.doubleBucketCount=hits.A||0;                 // 期望 2（两个主题各一个桶）
    var emptyBucket=g1.filter(function(x){return /未分组/.test(x.title)});
    R.emptyBucketExists=emptyBucket.length>0;
    R.emptyBucketHasB=emptyBucket.length?
      emptyBucket.some(function(x){return x.names.indexOf('__B_无来源')>=0}):false;

    // --- 3) 按 priority（单值 select）分组 + 未分组桶 ---
    goto(api,'action','actions',{groupBy:'priority',sortBy:'',sortDir:'asc'});
    var g2=readGroups();
    R.prioGroups=g2.map(function(x){return x.title});
    R.prioEmptyHasB=g2.some(function(x){
      return /未分组/.test(x.title)&&x.names.indexOf('__B_无来源')>=0;
    });
    // 单值分组：每条只进一个桶，桶计数之和 === 可见行数（不重复不丢失）
    R.singleBucketTotal=g2.reduce(function(a,x){return a+x.count},0);
    R.rowTotal=readRowTitles().length;

    // --- 3b)空串语义：合并后 action.status 五态不含空串 → ''＝没填，归「未分组」；
    //         「空串①＝合法选项」分支改用探针字段 __empty（显式声明 value:''）保覆盖 ---
    // 2026-10-13 行动状态合并前：status 的选项表显式声明了 {value:'',label:'正常推进'} → 空串单独成桶；
    // 合并后与 priority 同档（选项表无空串项 → 归未分组）。两分支必须走不同路径。
    goto(api,'action','actions',{groupBy:'status',sortBy:'',sortDir:'asc'});
    R.statusGroups=readGroups().map(function(x){return x.title});
    R.statusHasUngrouped=R.statusGroups.some(function(t){return /未分组/.test(t)});
    var stUng=readGroups().filter(function(x){return /未分组/.test(x.title)})[0];
    R.statusUngroupedHasEmpty=!!(stUng&&stUng.names.indexOf('__B_无来源')>=0&&stUng.names.indexOf('__D_无截止')>=0);
    goto(api,'action','actions',{groupBy:'priority',sortBy:'',sortDir:'asc'});
    R.prioGroupsHasUngrouped=readGroups().some(function(x){return /未分组/.test(x.title)});
    // 空串①分支（声明的空串项是真值）—— 探针字段 __empty：a1/a4 为 ''，应走 val: 分支单独成桶。
    // 注意：__empty 无静态 labeler → 桶标题回落 '（空）'（labelOf 兜底）；关键语义是**不进「未分组」**。
    goto(api,'action','actions',{groupBy:'__empty',sortBy:'',sortDir:'asc'});
    var eGs=readGroups();
    R.emptyValGroups=eGs.map(function(x){return x.title});
    var eBucket=eGs.filter(function(x){return x.title.indexOf('（空）')===0})[0];
    R.emptyValBucketHasA=!!(eBucket&&eBucket.names.indexOf('__A_双来源')>=0);
    R.emptyValBucketHasD=!!(eBucket&&eBucket.names.indexOf('__D_无截止')>=0);
    R.emptyValNeverUngrouped=!eGs.some(function(x){return /未分组/.test(x.title)});
    R.emptyValXBucket=eGs.some(function(x){return x.title.indexOf('X')===0&&x.names.indexOf('__B_无来源')>=0});

    // --- 4) 排序：按 dueDate。a1=2099-12-31 / a2=2099-06-01 / a3=2099-01-01 / a4=空
    //        → 升序 C,B,A,D（空恒最后）；降序 A,B,C,D（空仍恒最后，不受方向影响）
    goto(api,'action','actions',{groupBy:'',sortBy:'dueDate',sortDir:'asc'});
    R.probeAsc=readRowTitles().filter(function(n){return n.indexOf('__')===0});
    goto(api,'action','actions',{groupBy:'',sortBy:'dueDate',sortDir:'desc'});
    R.probeDesc=readRowTitles().filter(function(n){return n.indexOf('__')===0});
    // 空值恒最后：两种方向下 __D_无截止 都必须排在探针记录末位
    R.blankLastAsc=R.probeAsc.length>0&&R.probeAsc[R.probeAsc.length-1]==='__D_无截止';
    R.blankLastDesc=R.probeDesc.length>0&&R.probeDesc[R.probeDesc.length-1]==='__D_无截止';

    // --- 5) 非法字段自动回落（模拟字段被删/改名）---
    goto(api,'action','actions',{groupBy:'__nosuch__',sortBy:'__nosuch__',sortDir:'desc'});
    var v=B.vcfgOf(vw);
    R.invalidFallsBack=(v.groupBy===''&&v.sortBy==='');
    R.invalidStillRenders=$$('#ntPage .nt-li').length>0;
    R.badTokens=B.badTokens?B.badTokens($('#ntPage')):null;

    // --- 6) 方向/清除按钮的显示条件 ---
    goto(api,'action','actions',{groupBy:'',sortBy:'dueDate',sortDir:'asc'});
    R.dirBtnText=(function(){var b=$('[data-act="vcgdir"]');return b?tx(b):'(none)'}());
    R.clearBtnWhenConfigured=!!$('[data-act="vcgclear"]');
    goto(api,'action','actions',{groupBy:'priority',sortBy:'dueDate',sortDir:'desc'});
    R.dirBtnTextDesc=(function(){var b=$('[data-act="vcgdir"]');return b?tx(b):'(none)'}());
    goto(api,'action','actions',{groupBy:'',sortBy:'',sortDir:'asc'});
    R.noDirBtnWithoutSort=!$('[data-act="vcgdir"]');
    R.noClearBtnWhenClean=!$('[data-act="vcgclear"]');

    // --- 7) 闸门（【第八批·第五回】由「白名单」改为「有 ds 即开放」）---
    //   新口径：凡 view.ds 存在 → 显示配置条；无 ds 的面板类视图（state / custom 等）→ 不显示。
    //   全面放开后原本的「非白名单页/视图无条」三条负向断言全部翻转，另补两条无 ds 负向。
    goto(api,'level',null,null);
    R.otherPageHasCfg=$$('[data-vcfg]').length===2;      // level/list 有 ds → 有条
    goto(api,'checkin','logs',null);
    R.otherViewSamePageHasCfg=$$('[data-vcfg]').length===2;  // logs（habitlog ds）→ 有条
    goto(api,'task','tasks',null);
    R.taskViewHasCfg=$$('[data-vcfg]').length===2;
    goto(api,'habit','habits',null);
    R.taskHabitsHasCfg=$$('[data-vcfg]').length===2;     // habits（habit ds）→ 有条
    goto(api,'review','prog',null);
    R.noDsViewNoCfg=$$('[data-vcfg]').length===0;        // prog（进度盘）无 ds → 无条
    goto(api,'settings','data',null);
    R.customViewNoCfg=$$('[data-vcfg]').length===0;      // settings/custom 无 ds → 无条

    // 清理
    api.data.dev.actions=api.data.dev.actions.filter(function(x){
      return probe.indexOf(x)<0;
    });
    // 还原 SCHEMA.action.fields（摘掉探针临时挂的 __tags 字段）
    B.schema.action.fields=origFields;
    R.schemaRestored=(api.dsFields('action').filter(function(f){return f.key==='__tags'}).length===0);
    R.actionRealFields=api.dsFields('action').map(function(f){return f.key});
    goto(api,'action','actions',null);
    R.cleaned=api.data.dev.actions.filter(function(x){
      return String(x.name).indexOf('__')===0;
    }).length===0;
    return R;
  }

  window.__vprobe={readGroups:readGroups,vcfgChecks:vcfgChecks,ready:true};
})();
