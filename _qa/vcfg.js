// _qa/vcfg.js —— VIEWCFG 行为断言驱动（单次 Edge 启动）
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,rowsOf:rowsOf,curView:curView};',
  '  window.__qaApi2={vcfgOf:vcfgOf,setVcfg:setVcfg,groupableKeys:groupableKeys,',
  '    sortableKeys:sortableKeys,buildBuckets:buildBuckets,cmpBy:cmpBy,loadVcfg:loadVcfg,',
  '    badTokens:function(r){var t=(r&&r.textContent)?r.textContent:"",h=[];',
  '      ["undefined","NaN","[object Object]","[object Array]"].forEach(function(k){if(t.indexOf(k)>=0)h.push(k)});return h},',
  '    schema:SCHEMA,',
  '    ls:function(){try{return localStorage.getItem("wb_xiren_vcfg_v1")}catch(e){return null}}};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');
const probe=fs.readFileSync(path.join(__dirname,'vcfg_probe.js'),'utf8');
// ⚠️ 必须用函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义，
//    会把探针中的 function $$( 变成 function $(（选择器版），直接炸 querySelectorAll。
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__vprobe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>200){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      try{ out.v=window.__vprobe.vcfgChecks(); }catch(e){ out.v={err:e.message,stack:(e.stack||"").split("\\n").slice(0,4)} }',
  // 持久化验证：重载后配置仍在（模拟刷新）
  '      try{',
  '        var view=window.__api.PAGES.filter(function(p){return p.id==="action"})[0].views.filter(function(v){return v.key==="actions"})[0];',
  '        window.__qaApi2.setVcfg(view,{groupBy:"priority",sortBy:"dueDate",sortDir:"desc"});',
  '        out.stored=window.__qaApi2.ls();',
  '        var re=window.__qaApi2.loadVcfg();',
  '        out.reloaded=(re[view.key]||{});',
  '        window.__qaApi2.setVcfg(view,{groupBy:"",sortBy:"",sortDir:"asc"});',
  '        window.__qaApi2.setVcfg(view,{groupBy:"__bad__",sortBy:"__bad__",sortDir:"zzz"});',
  '        out.evilStored=window.__qaApi2.ls();',
  '        out.evilLoaded=window.__qaApi2.loadVcfg()[view.key];',
  '      }catch(e){ out.persist={err:e.message} }',
  '      try{ out.traverse=window.__probe?window.__probe.traverseAll():{err:"no main probe"}; }catch(e){ out.traverse={err:e.message} }',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },500);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'</'+'script>\n</body>'});

// 复用 probe.js 的 traverseAll（只取遍历能力）
const mp=fs.readFileSync(path.join(__dirname,'probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+mp+'</'+'script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_vcfg_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=6000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.on('data',function(d){dom+=d.toString()});
p.stderr.on('data',function(d){err+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},150000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,200));return}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,800));return}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  if(o.v&&o.v.err){console.log('PROBE ERROR: '+o.v.err);console.log(JSON.stringify(o.v.stack));process.exit(1)}
  const v=o.v||{};
  console.log('===== 配置条渲染 =====');
  ok('行动/actions 视图已找到',v.viewFound===true);
  ok('两个下拉（分组+排序）',v.cfgSelects===2,v.cfgSelects);
  // 【2026-10-28】筛选条复用同一套 .vcfg / .vcfg-lab 视觉语言（「筛选 分组 排序」三个标签）。
  //   原断言要求标签**恰好**两项 → 筛选条上线后恒红（v61/v62/v63 备份上同样红＝旧红）。
  //   意图不变：VIEWCFG 的「分组 / 排序」两个标签必须在，且分组在排序之前。
  ok('标签含「分组」「排序」且分组在排序之前',
    (v.cfgLabels||[]).indexOf('分组')>=0&&(v.cfgLabels||[]).indexOf('排序')>=0&&
    (v.cfgLabels||[]).indexOf('分组')<(v.cfgLabels||[]).indexOf('排序'),v.cfgLabels);
  console.log('===== 候选从 SCHEMA 派生 =====');
  // 口径：候选**完全由 dsFields 派生**，不硬编码字段名。
  // taskId（所属任务）与 status（完成态所在字段，2026-10-13 由 done 布尔合并而来）都保留 ——
  // 前者本就是该视图的默认分组，用户需要能切回；后者五态分组在推进/复盘视角里也是常用分组。
  ok('可分组含 priority(select)',v.optHasPriority===true,v.groupOpts);
  ok('可分组含 status(select)',v.optHasStatus===true);
  ok('可分组含 taskId（默认分组，需可切回）',v.optHasTaskId===true,v.groupOpts);
  ok('可分组排除 name（无 type 的自由文本）',v.optHasNameInGroup===false,v.groupOpts);
  ok('可分组排除 date（日期只给排序）',v.optHasDueDateInGroup===false,v.groupOpts);
  ok('可排序含 dueDate',v.optHasDueDateInSort===true,v.sortOpts);
  ok('可排序含 startDate',v.optHasStartDateInSort===true);
  ok('可排序排除 note（textarea）',v.optHasNoteInSort===false,v.sortOpts);
  console.log('===== 默认行为不变 =====');
  ok('未配置时按任务分组',v.defaultHasTaskGroup===true,v.defaultGroups);
  console.log('===== 多值分组（一行进多桶）=====');
  ok('双来源行动出现在 2 个桶',v.doubleBucketCount===2,v.doubleBucketCount);
  ok('存在未分组桶',v.emptyBucketExists===true,v.multiGroups);
  ok('无来源记录归入未分组',v.emptyBucketHasB===true,v.multiGroups);
  ok('分组标题解析成来源名而非原始 id',v.multiGroups.every(function(t){return !/^[a-z]+:[a-z0-9]{6,}$/.test(t)}),v.multiGroups);
  console.log('===== 单值分组 =====');
  ok('未设优先级的记录归未分组',v.prioEmptyHasB===true,v.prioGroups);
  ok('单值分组总数不重复不丢失',v.singleBucketTotal===v.rowTotal,v.singleBucketTotal+'/'+v.rowTotal);
  console.log('===== 空串语义（合法选项 vs 没填）=====');
  // 【行动状态合并·2026-10-13】status 五态不含空串项 → '' 与 priority 同档＝没填，归「未分组」。
  ok('status 未填（空串）归未分组 — 合并后五态不再含空串',v.statusHasUngrouped===true,v.statusGroups);
  ok('未分组桶里正是两条空状态记录',v.statusUngroupedHasEmpty===true,v.statusGroups);
  ok('status 分组标题用选项值（推进中/暂停）',
     v.statusGroups.some(function(t){return t.indexOf('推进中')===0})
     &&v.statusGroups.some(function(t){return t.indexOf('暂停')===0}),v.statusGroups);
  ok('priority 的空串＝没填 → 归未分组',v.prioGroupsHasUngrouped===true,v.prioGroups);
  // 「空串①＝合法选项」分支的机制覆盖：改用探针字段 __empty（显式声明 value:''）保住
  ok('声明的空串项是真值 → 单独成桶，不归未分组（探针 __empty）',
     v.emptyValBucketHasA===true&&v.emptyValBucketHasD===true&&v.emptyValNeverUngrouped===true,
     {g:v.emptyValGroups,a:v.emptyValBucketHasA,d:v.emptyValBucketHasD,n:v.emptyValNeverUngrouped});
  ok('__empty 的非空值走常规单值桶（X 桶）',v.emptyValXBucket===true,v.emptyValGroups);
  console.log('===== 排序 =====');
  // a1=2099-12-31 / a2=2099-06-01 / a3=2099-01-01 / a4=空dueDate
  ok('升序探针记录在序',
     JSON.stringify(v.probeAsc)===JSON.stringify(['__C_单来源','__B_无来源','__A_双来源','__D_无截止']),v.probeAsc);
  ok('降序为升序的逆序（空值除外）',
     JSON.stringify(v.probeDesc)===JSON.stringify(['__A_双来源','__B_无来源','__C_单来源','__D_无截止']),v.probeDesc);
  ok('空dueDate 升序时恒排最后',v.blankLastAsc===true,v.probeAsc);
  ok('空 dueDate 降序时仍恒排最后',v.blankLastDesc===true,v.probeDesc);
  console.log('===== 非法配置回落 =====');
  ok('非法字段自动清空',v.invalidFallsBack===true,v.invalidFallsBack);
  ok('非法配置下页面仍渲染',v.invalidStillRenders===true);
  ok('无脏标记',Array.isArray(v.badTokens)&&v.badTokens.length===0,v.badTokens);
  console.log('===== 方向/清除按钮 =====');
  ok('选了排序显示方向钮且文案为升序',v.dirBtnText==='升序',v.dirBtnText);
  ok('降序时方向钮文案为降序',v.dirBtnTextDesc==='降序',v.dirBtnTextDesc);
  ok('未选排序不显示方向钮',v.noDirBtnWithoutSort===true);
  ok('已配置时显示清除钮',v.clearBtnWhenConfigured===true);
  ok('未配置时不显示清除钮',v.noClearBtnWhenClean===true);
  console.log('===== 闸门（第八批·第五回：全站放开，闸门=有 ds）=====');
  ok('level 页有配置条（全站放开后）',v.otherPageHasCfg===true,v.otherPageHasCfg);
  ok('同页其它视图也有配置条（action/logs）',v.otherViewSamePageHasCfg===true,v.otherViewSamePageHasCfg);
  ok('任务页 tasks 视图有配置条',v.taskViewHasCfg===true,v.taskViewHasCfg);
  ok('习惯页 habits 视图有配置条（habit ds）',v.taskHabitsHasCfg===true,v.taskHabitsHasCfg);
  ok('无 ds 的面板视图（review/prog）无配置条（新闸门）',v.noDsViewNoCfg===true,v.noDsViewNoCfg);
  ok('无 ds 的 settings/custom 视图无配置条',v.customViewNoCfg===true,v.customViewNoCfg);
  console.log('===== 持久化 =====');
  ok('localStorage 已写入',!!o.stored,o.stored);
  ok('重载后配置一致',JSON.stringify(o.reloaded)===JSON.stringify({groupBy:'priority',sortBy:'dueDate',sortDir:'desc'}),o.reloaded);
  ok('脏值被规范化（groupBy/sortBy 丢弃非法值、sortDir 回落 asc）',
     o.evilLoaded&&o.evilLoaded.sortDir==='asc'&&o.evilLoaded.groupBy==='__bad__',o.evilLoaded);
  console.log('===== 全量遍历 =====');
  ok('遍历无脏标记',o.traverse&&o.traverse.bad&&o.traverse.bad.length===0,o.traverse&&o.traverse.bad);
  console.log('===== 清理 =====');
  ok('探针数据已移除',v.cleaned===true);
  // 探针为覆盖「多值 tags 分桶」临时给 SCHEMA.action 挂了 __tags 字段 → 必须已还原，
  // 否则后续断言跑在一个被污染的字段表上（这类污染最难查）。
  ok('探针临时字段已从 SCHEMA.action 还原',v.schemaRestored===true,v.actionRealFields);
  ok('action 真实字段表不含 __tags',(v.actionRealFields||[]).indexOf('__tags')<0,v.actionRealFields);
  console.log('');
  console.log('===== VIEWCFG 结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
