// _qa/port14_probe.js —— 【2026-10-16】图书馆四字段改单选（主题标签/来源/关联任务/关联内容选题）探针
// 口径：① boot 后 normalize 把历史数组值规整为单值字符串（结构适配）；
//   ② 编辑器里四字段为 select 下拉（非 tags 芯片）；③ 选中/保存写单值；
//   ④ 来源反链走 sourceIdsMatch 的单值兼容；⑤ 空值干净。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }

  // ===== ① normalize 规整：四字段全为字符串 =====
  function normChecks(){
    var api=A(),R={};
    var l=api.dsList('collection');
    R.count=l.length;
    // ⚠️ 口径：规整只处理**数组**；种子本就没有 taskIds/ideaIds（undefined）→ 缺失也算合规
    R.allStr=l.every(function(x){
      return typeof x.topicIds==='string'&&typeof x.sourceIds==='string'
        &&(x.taskIds==null||typeof x.taskIds==='string')&&(x.ideaIds==null||typeof x.ideaIds==='string');
    });
    // 多元素案例：「卡片笔记写作法」原 topicIds=[tp1,tp3] → 规整为首元素 tp1（保留用户最先挂的）
    var card=l.filter(function(x){return x.name==='卡片笔记写作法'})[0];
    R.cardFound=!!card;
    R.cardTopic=card?card.topicIds:null;
    R.cardIsTp1=!!(card&&card.topicIds===(api.data.content.topics[0]||{}).id);
    // 单元素案例：「漫长的季节」原 [tp3] → tp3
    var ml=l.filter(function(x){return x.name==='漫长的季节'})[0];
    R.mlIsTp3=!!(ml&&ml.topicIds===(api.data.content.topics[2]||{}).id);
    // 空数组案例：「沙丘 2」原 [] → 空串 ''
    var dune=l.filter(function(x){return x.name==='沙丘 2'})[0];
    R.duneEmpty=!!(dune&&dune.topicIds==='');
    return R;
  }

  // ===== ② 编辑器控件：select 下拉（非芯片）=====
  function editorChecks(){
    var api=A(),R={};
    var c0=api.dsList('collection')[0];
    api.openRecord('collection',c0.id);
    R.hasTopicSel=!!$('#detailPanel select[data-pf="topicIds"]');
    R.hasSourceSel=!!$('#detailPanel select[data-pf="sourceIds"]');
    R.hasTaskSel=!!$('#detailPanel select[data-pf="taskIds"]');
    R.hasIdeaSel=!!$('#detailPanel select[data-pf="ideaIds"]');
    R.noTopicChip=$$('#detailPanel .nchip[data-key="topicIds"]').length===0;
    R.noSourceChip=$$('#detailPanel .nchip[data-key="sourceIds"]').length===0;
    // 选中态：select.value === 记录值（种子主题挂 tp1）
    var ts=$('#detailPanel select[data-pf="topicIds"]');
    R.topicSelVal=ts?ts.value:'';
    R.topicSelMatch=!!(ts&&c0.topicIds&&ts.value===c0.topicIds);
    // 选项含主题名（非裸 id）
    R.optTexts=(ts?Array.prototype.slice.call(ts.options):[]).map(function(o){return o.textContent}).slice(0,5);
    R.optHasName=!!(ts&&Array.prototype.slice.call(ts.options).some(function(o){return (o.textContent||'').length>0&&o.value!==''}));
    // 对照：被引文献仍是芯片（tags 未动）
    R.refStillChip=$$('#detailPanel .nchip[data-key="refIds"]').length>0;
    R.panelBad=badTokens($('#detailPanel'));
    api.closeModal();api.refreshAll();
    return R;
  }

  // ===== ③ 保存：改选另一个主题 → 写单值字符串 =====
  function saveChecks(){
    var api=A(),R={};
    var c0=api.dsList('collection')[0];
    var orig=c0.topicIds;
    var tp2=(api.data.content.topics[1]||{}).id;
    R.hasTp2=!!tp2;
    api.openRecord('collection',c0.id);
    var ts=$('#detailPanel select[data-pf="topicIds"]');
    if(ts&&tp2){
      ts.value=tp2;
      ts.dispatchEvent(new Event('change',{bubbles:true}));
      R.savedType=typeof c0.topicIds;
      R.savedIsTp2=(c0.topicIds===tp2);
    }
    // 清空 → 空串（v46 空选项机制）
    var ts2=$('#detailPanel select[data-pf="topicIds"]');
    if(ts2){
      ts2.value='';
      ts2.dispatchEvent(new Event('change',{bubbles:true}));
      R.cleared=(c0.topicIds==='');
    }
    R.bad=badTokens($('#detailPanel'));
    // 还原
    c0.topicIds=orig;api.closeModal();api.refreshAll();
    R.restored=(c0.topicIds===orig);
    return R;
  }

  // ===== ④ 来源反链：单值 sourceIdsMatch =====
  function sourceLinkChecks(){
    var api=A(),R={};
    var nb=api.dsList('note')[0];
    var A1={id:'p14_'+Date.now(),name:'__port14来源测试__',kind:'书',status:'未开始',progress:'',rating:'',
      topicIds:'',sourceIds:'note:'+nb.id,taskIds:'',ideaIds:'',refIds:[],qualityId:'',
      acquiredAt:'',finishedAt:'',url:'',author:'',year:'',note:'',updatedAt:Date.now(),deletedAt:''};
    api.dsList('collection').push(A1);
    api.refreshAll();
    api.openRecord('note',nb.id);
    var npks=$$('#detailPanel .npk').map(tx);
    R.hasCollEdge=npks.some(function(x){return x.indexOf('收藏')===0});
    // ⚠️ 不使用「面板文本含 A1 名」判定：note 的「来源」是 tags，其候选芯片天然列出所有收藏（含 A1），
    //   该文本判定恒真、不敏感（实测教训）。改用 sourceIdsMatch 单元测直接验证单值兼容：
    R.unitSingle=api.sourceIdsMatch({sourceIds:'note:x1'},'sourceIds','x1');     // 单值命中
    R.unitArray=api.sourceIdsMatch({sourceIds:['note:x1']},'sourceIds','x1');    // 数组命中（note 侧仍 tags）
    R.unitMiss=api.sourceIdsMatch({sourceIds:'note:x2'},'sourceIds','x1');       // 不命中
    R.unitEmpty=api.sourceIdsMatch({sourceIds:''},'sourceIds','x1');             // 空值不命中
    R.panelBad=badTokens($('#detailPanel'));
    api.closeModal();
    // 反向：A1 面板里「来源」下拉应选中 nb（"note:xxx" 编码）
    api.openRecord('collection',A1.id);
    var ss=$('#detailPanel select[data-pf="sourceIds"]');
    R.sourceSelVal=ss?ss.value:'';
    R.sourceSelMatch=!!(ss&&ss.value==='note:'+nb.id);
    api.closeModal();
    // 清理
    api.data.content.collection=api.data.content.collection.filter(function(x){return x.id!==A1.id});
    api.refreshAll();
    R.left=api.dsList('collection').filter(function(x){return x.name==='__port14来源测试__'}).length;
    return R;
  }

  // ===== ⑤ 表格/页面无脏标记 =====
  function sweepChecks(){
    var api=A(),R={};
    api.setPage('library');api.ui.tab.library='all';api.refreshAll();
    R.libBad=badTokens($('#ntPage'));
    api.openRecord('collection',api.dsList('collection')[0].id);
    R.panelBad=badTokens($('#detailPanel'));
    api.closeModal();api.refreshAll();
    return R;
  }

  window.__port14probe={
    normChecks:normChecks,editorChecks:editorChecks,saveChecks:saveChecks,
    sourceLinkChecks:sourceLinkChecks,sweepChecks:sweepChecks
  };
})();
