// _qa/port2_probe.js —— 第二批「AI问答」功能探针（注入到应用副本里运行）
// 覆盖：① 侧栏 14 页 + qa 页可达 + 表头  ② qa 弹窗 9 字段 + 模型 6 项 + 速加框
//      ③ 四条关联全链路（qa→topic/idea/collection/level 四父记录反链）
//      ④ 笔记反向（note.qaIds → qa 弹窗「笔记」反链）
//      ⑤ 模型速加（写 qaModels、不污染 collectKinds/levelKinds、记录选中、持久化）
//      ⑥ 全站遍历无脏 token + 各 ds 弹窗无脏标记   ⑦ 探针自还原
// ⚠️ 记录编辑器默认在 #detailPanel（滴答二期右栏面板；窄屏才回落 #modalRoot）；标量字段带 data-pf，tags 字段是 .nchip[data-key]（无 data-pf）。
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

  // ---------- ① 侧栏 / 页面可达 / 表头 ----------
  function pageChecks(){
    var api=A(),R={};
    R.pageCount=(api.PAGES||[]).length;
    var qp=null;(api.PAGES||[]).forEach(function(p){if(p.id==='qa')qp=p});
    R.qaPageFound=!!qp;
    R.qaPageLabel=qp?qp.label:null;
    R.qaGroup=qp?qp.group:null;
    R.qaIcon=qp?qp.icon:null;
    R.qaViewCount=qp?qp.views.length:0;
    // 侧栏导航项
    var side=$('#ntTree');
    var link=side?side.querySelector('.nav-link[data-page="qa"]'):null;
    R.sideHasQa=!!link;
    R.sideQaText=link?tx(link):null;
    R.sideLinkCount=side?side.querySelectorAll('.nav-link').length:0;
    // 进入 qa 页 → 表头/表体
    api.setPage('qa');
    var host=$('#ntPage');
    R.qaOnPage=(api.ui.page==='qa');
    R.pageTitle=(host&&host.querySelector('h1'))?tx(host.querySelector('h1')):null;
    R.tableFound=!!(host&&host.querySelector('.nt-tbl'));
    R.tableHead=host?$$('.nt-tbl thead th',host).map(tx):[];
    R.tableRows=host?$$('.nt-tbl tbody tr',host).length:0;
    R.tableBad=badTokens(host);
    // 【2026-10-28】topicIds 由 tags 改 select 后，表格走 labelOf 而不是 fkName：
    //   必须显示主题名；若显示原始 id，说明 LABELERS.qa 没挂上（没有 DOM 断言时这种退化看不出来）。
    var q0=api.dsList('qa')[0],tp0=api.dsList('topic')[0];
    R.tableText=tx(host&&host.querySelector('.nt-tbl'));
    R.tableHasTopicName=!!(tp0&&tp0.name&&R.tableText.indexOf(tp0.name)>=0);
    R.tableHasRawId=!!(q0&&q0.topicIds&&R.tableText.indexOf(String(q0.topicIds))>=0);
    return R;
  }

  // ---------- ② qa 弹窗字段 + 模型下拉 + 速加框 ----------
  function qaModalChecks(){
    var api=A(),R={};
    var rec=api.dsList('qa')[0];if(!rec)return {err:'no qa rec'};
    api.openRecord('qa',rec.id);
    var scope=$('#detailPanel');
    if(!scope)return {err:'no #detailPanel'};
    var pfs=$$('[data-pf]',scope).map(function(e){return e.getAttribute('data-pf')});
    var pfu={};pfs.forEach(function(k){pfu[k]=true});
    var chips=$$('.nchip[data-act="tagtoggle"]',scope).map(function(e){return e.getAttribute('data-key')});
    var chipu={};chips.forEach(function(k){chipu[k]=true});
    R.pfScalars=pfs;
    // 标量：title / question / model / link / createdAt
    R.hasTitle=!!pfu.title;R.hasQuestion=!!pfu.question;R.hasModel=!!pfu.model;
    R.hasLink=!!pfu.link;R.hasCreatedAt=!!pfu.createdAt;
    // 【2026-10-28】四个关联字段由 tags 改 select → 不再出现在 .nchip 里，改为 data-pf
    R.hasTopicIds=!!pfu.topicIds;R.hasIdeaIds=!!pfu.ideaIds;
    R.hasCollectionIds=!!pfu.collectionIds;R.hasLevelIds=!!pfu.levelIds;
    R.hasTaskId=!!pfu.taskId;
    R.chipKeys=chips;
    // 10 字段齐（5 标量 + 5 单值下拉：四个关联 + 关联任务）
    R.total10=['title','question','model','link','createdAt'].every(function(k){return !!pfu[k]})
      &&['topicIds','ideaIds','collectionIds','levelIds','taskId'].every(function(k){return !!pfu[k]});
    // 模型下拉 6 项
    var sel=null;
    $$('select[data-pf]',scope).forEach(function(x){if(x.getAttribute('data-pf')==='model')sel=x});
    R.modelOpts=sel?Array.prototype.slice.call(sel.options).map(function(o){return o.getAttribute('value')}):[];
    R.modelCount=R.modelOpts.length;
    R.modelHas6=['DeepSeek','Kimi','豆包','通义','GPT','Claude'].every(function(k){return R.modelOpts.indexOf(k)>=0});
    R.modelValue=sel?sel.value:null;
    // 速加框
    var box=scope.querySelector('.nt-kindnew[data-kindds="qa"]');
    R.addBoxFound=!!box;
    R.addBoxKey=box?box.getAttribute('data-kindnew'):null;
    // 【2026-10-28·偏好收敛】网页链接**默认留空**（用户要自己填），所以这里分两段验：
    //   ① 空值时不应渲染任何锚点（只显示占位符）；② 填了 https 地址才出现可点锚点 + noopener。
    //   ⚠️ 不要在空白状态下断言「有锚点」—— 那与「默认留空」的需求直接冲突。
    var anchorOf=function(){
      return $$('a.nt-link',scope).filter(function(x){return /^https?:\/\//i.test(x.getAttribute('href')||'')})[0]||null;
    };
    R.seedLinkEmpty=!(rec.link&&String(rec.link).length);
    var laEmpty=anchorOf();
    R.linkAnchorWhenEmpty=!!laEmpty;
    var origLink=rec.link;
    rec.link='https://example.com/qa-answer';
    api.closeModal();
    api.openRecord('qa',rec.id);
    var scope2=$('#detailPanel');
    var la2=scope2?$$('a.nt-link',scope2).filter(function(x){return /^https?:\/\//i.test(x.getAttribute('href')||'')})[0]||null:null;
    R.linkAnchor=!!la2;
    R.linkHref=la2?la2.getAttribute('href'):null;
    R.linkRel=la2?String(la2.getAttribute('rel')||''):null;
    R.linkTarget=la2?la2.getAttribute('target'):null;
    rec.link=origLink;
    api.closeModal();
    R.modalBad=badTokens(scope);
    return R;
  }

  // ---------- ③ 四条关联全链路 ----------
  function assocChecks(){
    var api=A(),R={parts:{}};
    var q=api.dsList('qa')[0];if(!q)return {err:'no qa rec'};
    R.qaId=q.id;R.qaTitle=q.title;
    var pairs=[['topic','topicIds'],['idea','ideaIds'],['collection','collectionIds'],['level','levelIds']];
    pairs.forEach(function(pr){
      var ds=pr[0],key=pr[1],pr2={};
      // 【2026-10-28】四个关联字段由 tags 数组改单值 select：这里必须兼容两种形态。
      //   ⚠️ 直接 `(q[key]||[])` 会把字符串当数组用（ids.length = 字符串长度 18、ids[0] = 首字符），
      //   表现为「反链一条都找不到」，极易被误判成产品 bug。
      var raw=q[key];
      var ids=Array.isArray(raw)?raw:(raw?[raw]:[]);
      pr2.ids=ids.length;
      if(!ids.length){pr2.ok=false;pr2.why='seed 未挂 '+key;R.parts[key]=pr2;return}
      var pid=ids[0];
      var hits=api.backlinksOf(ds,pid),grp=null;
      hits.forEach(function(g){if(g.ds==='qa')grp=g});
      pr2.backlinkFound=!!grp;
      pr2.rows=grp?(grp.rows||[]).length:0;
      pr2.hasQa=!!(grp&&(grp.rows||[]).some(function(r){return r.id===q.id}));
      // DOM：打开父记录编辑器（#detailPanel），扫字段
      api.openRecord(ds,pid);
      var scope=$('#detailPanel'),t=tx(scope);
      pr2.domHasLabel=t.indexOf('AI问答')>=0;
      pr2.domHasTitle=t.indexOf(q.title)>=0;
      pr2.modalBad=badTokens(scope);
      api.closeModal();
      pr2.ok=pr2.hasQa&&pr2.domHasLabel&&pr2.domHasTitle;
      R.parts[key]=pr2;
    });
    return R;
  }

  // ---------- ④ 笔记反向：note.qaIds → qa 弹窗出现「笔记」反链 ----------
  function noteReverseCheck(){
    var api=A(),R={};
    var q=api.dsList('qa')[0],note=api.dsList('note')[0];
    if(!q||!note)return {err:'missing rec'};
    var orig=note.qaIds;                       // ⚠️ 改动前抓原值
    R.origHad=Array.isArray(orig)?orig.slice():orig;
    note.qaIds=[q.id];
    var hits=api.backlinksOf('qa',q.id),grp=null;
    hits.forEach(function(g){if(g.ds==='note')grp=g});
    R.backlinkFound=!!grp;
    R.rows=grp?(grp.rows||[]).length:0;
    R.hasNote=!!(grp&&(grp.rows||[]).some(function(r){return r.id===note.id}));
    api.openRecord('qa',q.id);
    var scope=$('#detailPanel'),t=tx(scope);
    R.domHasLabel=t.indexOf('笔记')>=0;
    R.domHasNoteTitle=t.indexOf(note.title)>=0;
    R.modalBad=badTokens(scope);
    api.closeModal();
    note.qaIds=orig;
    api.refreshAll();
    R.restored=JSON.stringify(note.qaIds)===JSON.stringify(R.origHad);
    return R;
  }

  // ---------- ⑤ 模型速加：写 qaModels、不污染其它 kind 表、记录选中、持久化 ----------
  function modelAddFlow(){
    var api=A(),R={};
    var rec=api.dsList('qa')[0];if(!rec)return {err:'no qa rec'};
    var origModel=rec.model;                   // ⚠️ 改动前抓原值
    var origQa=(api.data.settings.qaModels||[]).slice();
    var origCol=(api.data.settings.collectKinds||[]).slice();
    var origLv=(api.data.settings.levelKinds||[]).slice();
    api.openRecord('qa',rec.id);
    var scope=$('#detailPanel');
    var inp=scope?scope.querySelector('.nt-kindnew[data-kindds="qa"]'):null;
    R.inputFound=!!inp;
    if(inp){inp.value='文心一言';dispatchEnter(inp)}
    R.qaModelsNow=(api.data.settings.qaModels||[]).slice();
    R.persisted=R.qaModelsNow.indexOf('文心一言')>=0;
    R.noBleedCollect=(api.data.settings.collectKinds||[]).indexOf('文心一言')<0;
    R.noBleedLevel=(api.data.settings.levelKinds||[]).indexOf('文心一言')<0;
    R.recModelNow=rec.model;
    R.selectedImmediately=(rec.model==='文心一言');
    var scope2=$('#detailPanel'),sel=null;
    $$('select[data-pf]',scope2).forEach(function(x){if(x.getAttribute('data-pf')==='model')sel=x});
    R.optsAfterAdd=sel?Array.prototype.slice.call(sel.options).map(function(o){return o.getAttribute('value')}):[];
    R.newOptVisible=R.optsAfterAdd.indexOf('文心一言')>=0;
    R.selValueAfterAdd=sel?sel.value:null;
    R.modalBad=badTokens(scope2);
    // 持久化回读：重开弹窗（模拟一次重渲染后仍在新选项里）
    api.closeModal();
    api.openRecord('qa',rec.id);
    var scope3=$('#detailPanel');
    R.reopenHasOpt=!!(scope3&&tx(scope3).indexOf('文心一言')>=0);
    api.closeModal();
    // 还原
    api.data.settings.qaModels=origQa.slice();
    api.data.settings.collectKinds=origCol.slice();
    api.data.settings.levelKinds=origLv.slice();
    rec.model=origModel;
    api.refreshAll();
    R.restored=((api.data.settings.qaModels||[]).join(',')===origQa.join(','))&&rec.model===origModel;
    return R;
  }

  // ---------- ⑤ 关联任务反向：task 详情出现「AI问答」组 ----------
  function taskReverseCheck(){
    var api=A(),R={};
    var q=api.dsList('qa')[0];
    if(!q)return {err:'no qa rec'};
    R.taskId=q.taskId;
    if(!q.taskId)return {err:'qa 未挂 taskId'};
    var hits=api.backlinksOf('task',q.taskId),grp=null;
    hits.forEach(function(g){if(g.ds==='qa')grp=g});
    R.backlinkFound=!!grp;
    R.rows=grp?(grp.rows||[]).length:0;
    R.hasQa=!!(grp&&(grp.rows||[]).some(function(r){return r.id===q.id}));
    api.openRecord('task',q.taskId);
    var t=tx($('#detailPanel'));
    R.domHasLabel=t.indexOf('AI问答')>=0;
    R.domHasTitle=t.indexOf(q.title)>=0;
    R.modalBad=badTokens($('#detailPanel'));
    api.closeModal();
    R.ok=R.hasQa&&R.domHasLabel&&R.domHasTitle;
    return R;
  }

  // ---------- ⑥ 全站遍历 + 各 ds 弹窗无脏标记 ----------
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
    var keys=Object.keys(window.__qaApi2&&window.__qaApi2.schema||{});
    // 用 SCHEMA 全量：打开每个 ds 的首条记录，扫弹窗脏标记
    (window.__qaApi2&&window.__qaApi2.schemaKeys||[]).forEach(function(ds){
      var rec=null;
      try{rec=api.dsList(ds)[0]}catch(e){}
      if(!rec){R.ds.push(ds+':empty');return}
      try{
        api.openRecord(ds,rec.id);
        var b=badTokens($('#detailPanel'));
        if(b.length)R.bad.push(ds+':'+b.join(','));
        api.closeModal();
        R.ds.push(ds+':ok');
      }catch(e){R.bad.push(ds+':threw:'+e.message)}
    });
    R.dirty=R.bad.length;
    return R;
  }

  window.__port2probe={
    pageChecks:pageChecks,qaModalChecks:qaModalChecks,assocChecks:assocChecks,
    noteReverseCheck:noteReverseCheck,modelAddFlow:modelAddFlow,taskReverseCheck:taskReverseCheck,
    traverseAll:traverseAll,modalSweep:modalSweep
  };
})();
