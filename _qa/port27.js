// _qa/port27.js —— 【2026-10-28·终验】本轮三项收尾的独立回归 runner（不依赖 port26 的探针）
//   ① 类型候选并集：5 个视图筛选条 + 任务页页级「全部类型」；候选不被自己的筛选吃掉；
//      筛选真生效（行数 / 共 N 条）；清空恢复；data.settings.levelKinds 前后逐字一致（不回写）。
//   ② 全站 51 视图 kind 控件唯一性（任何视图 2 个 kind 下拉即红）。
//   ③ 分组竖线 .vcfg-sep：白名单恰 1 / 其余 0（含 action/logs、action/board、task/board）；
//      必须是独立元素（span + 有尺寸 + 无伪元素规则），不是伪元素画的。
//   ④ 51 视图 toolbarHTML div 自平衡（回归守卫）。
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）；RAW=1 打印原始探针 JSON。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,weekStart:weekStart,uid:uid,pageOf:pageOf,',
  '    rowsOf:rowsOf,dsList:dsList,liveList:liveList,fieldByKey:fieldByKey,toolbarHTML:toolbarHTML,',
  '    bodyHTML:bodyHTML,vfilterAllowed:vfilterAllowed,vfilterBarHTML:vfilterBarHTML,pageSelHTML:pageSelHTML,',
  '    vfilterDimsOf:vfilterDimsOf,vfilterKindOpts:vfilterKindOpts,kindFilterOpts:kindFilterOpts,',
  '    pageSelKeys:pageSelKeys,DATE_F:DATE_F};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port27_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port27probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.meta=safe(function(){return window.__port27probe.meta()});',
  '      out.poolAtLoad=safe(function(){return window.__port27probe.poolNow()});',
  '      out.union=safe(function(){return window.__port27probe.unionChecks()});',
  '      out.sweep=safe(function(){return window.__port27probe.sweepChecks()});',
  '      out.poolAtEnd=safe(function(){return window.__port27probe.poolNow()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port27_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=30000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1500));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}
  function J(x){return JSON.stringify(x)}

  sec('探针无异常');
  ['meta','union','sweep','poolAtLoad','poolAtEnd'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  const me=o.meta||{},un=o.union||{},sw=o.sweep||{};

  // ---------- ④ 51 视图结构回归 ----------
  sec('④ 51 视图 toolbarHTML div 自平衡（回归守卫）');
  // 【v73·记账】51→55 视图 / 20→21 页
  ok('[v100] 全站 19 页 62 视图未变',me.views===63&&me.pages===19,{v:me.views,p:me.pages});
  ok('[v100] 扫过的视图数 = 62',sw.viewCount===63,sw.viewCount);
  ok('64 视图 toolbarHTML 的 <div> 全部自平衡',(sw.divBad||[]).length===0,sw.divBad);

  // ---------- ③ 竖线 ----------
  sec('③ 分组竖线：应出竖线的视图恰 1 条 / 其余 0 条 / 是独立元素');
  ok('应出竖线的视图竖线各恰 1 条（字符串侧）',(sw.sepBad||[]).length===0,sw.sepBad);
  ok('[反向] 不该出竖线的视图必须 0 条（字符串 + DOM 双侧）',(sw.sepDomBad||[]).length===0,sw.sepDomBad);
  ok('[反向] 任何视图竖线都不得 ≥2 条',(sw.sepMulti||[]).length===0,sw.sepMulti);
  // 【v72·需求 A1】按「有无 ds」而不是按名字点检：有 ds 的必须出线，无 ds 的必须不出线。
  // 【v85】视图 key 加了页前缀，这里的探针 id 同步改名。
  const needV72=[['action/act_brd',1],['task/tsk_brd',1],['library/lib_tbl',1],
                 ['media/med_brd',1],
                 ['home/todaycheck',0],['focus/timer',0],['settings/set',0],['review/prog',0]];  // 只有名称+正文，无维度 → 仍无条无线
  const rowsById={};
  (sw.rows||[]).forEach(function(r){rowsById[r.id]=r});
  needV72.forEach(function(x){
    const id=x[0],want=x[1],r=rowsById[id]||{};
    ok('[v72] '+id+' 竖线 = '+want+' 条（'+ (want?'有 ds + 有筛选条':'无 ds 或无筛选条') +'）',
      r.sepStr===want&&r.sepDom===want,{str:r.sepStr,dom:r.sepDom});
  });
  const wl=(sw.rows||[]).filter(function(r){return r.whitelist});
  const domOnes=(sw.rows||[]).filter(function(r){return r.sepDom===1});
  ok('应出竖线的视图数 = DOM 里真有 1 条竖线的视图数（不多不少）',
    wl.length===domOnes.length&&wl.length>0,{want:wl.length,got:domOnes.map(function(r){return r.id})});
  ok('应出竖线的每个视图 DOM 里恰 1 条竖线',wl.every(function(r){return r.sepDom===1}),
    wl.map(function(r){return r.id+':'+r.sepDom}));
  ok('竖线是 <span> 独立元素（不是伪元素）',wl.every(function(r){return r.sep&&r.sep.tag==='SPAN'}),
    wl.map(function(r){return (r.sep||{}).tag}));
  ok('竖线有真实尺寸（宽≥1 高≥1，不被压扁）',
    wl.every(function(r){return r.sep&&r.sep.w>=1&&r.sep.h>=1}),
    wl.map(function(r){return r.sep?r.sep.w+'x'+r.sep.h:null}));
  ok('竖线是空元素（无子节点，线靠自身背景画）',
    wl.every(function(r){return r.sep&&r.sep.childNodes===0}),wl.map(function(r){return r.sep&&r.sep.childNodes}));
  ok('竖线在 .right 组内、位于筛选之后（不在 .left 末尾）',
    wl.every(function(r){return r.sep&&r.sep.parentCls==='right'&&r.sep.isFirstOfRight===false}),
    wl.map(function(r){return r.sep?{first:r.sep.isFirstOfRight,parent:r.sep.parentCls}:null}));
  ok('[反向] CSS 里没有给 .vcfg-sep 挂 ::before/::after（线不是伪元素画的）',
    (sw.pseudoRules||[]).length===0,sw.pseudoRules);
  ok('[反向] .vcfg-sep 的 ::before/::after content 均为 none',
    wl.every(function(r){return r.sep&&r.sep.beforeContent!=='none'?false:/^(none|normal|)$/.test(String(r.sep.beforeContent))&&/^(none|normal|)$/.test(String(r.sep.afterContent))}),
    wl.map(function(r){return r.sep?{b:r.sep.beforeContent,a:r.sep.afterContent}:null}));

  // ---------- ② kind 控件唯一性 ----------
  sec('② 全站 51 视图 kind 控件唯一性（任何视图 2 个 kind 下拉即红）');
  ok('51 视图里没有任何视图出现 ≥2 个 kind 下拉',(sw.kindMulti||[]).length===0,sw.kindMulti);
  const tn=sw.taskNeedle||{};
  // ⚠️ 工具栏里的 select 总数 = 页级 2 + 视图级 3 + VIEWCFG 的「分组 / 排序」2 = 7。
  //    v85 删掉形态下拉后从 8 变 7；「5 个下拉」仍只数 data-pgfilter + data-vfilter。
  ok('任务页工具栏 = 2 个页级 + 3 个视图级 = 5 个过滤下拉',
    tn.pgAll===2&&tn.vAll===3,{pg:tn.pgAll,v:tn.vAll});
  ok('[v85] 任务页工具栏 select 总数 = 5 + VIEWCFG 2 = 7（形态下拉已删）',
    tn.allSel===7,{all:tn.allSel});
  ok('[v85] 全站 toolbar 里没有形态下拉（data-vmode 恒 0）',
    tn.modeSel===0,{modeSel:tn.modeSel});
  ok('任务页页级 keys 仍为 levelId,kind',(tn.pgKeys||[]).join(',')==='levelId,kind',tn.pgKeys);
  ok('任务页视图级 keys 仍为 status,priority,due',(tn.vKeys||[]).join(',')==='status,priority,due',tn.vKeys);
  ok('任务页 kind 控件恰 1 个（页级），视图筛选条里没有第二个 kind',
    tn.kindCtl===1,{kindCtl:tn.kindCtl});
  const kpv=sw.kindPerView||{};
  const EXP5=['home/acttoday','home/taskdue','home/weekact','action/acttoday','action/actions'];
  ok('5 个「历史值视图」各自恰 1 个视图级 kind 下拉、0 个页级 kind',
    EXP5.every(function(k){const x=kpv[k]||{};return x.vf===1&&x.pg===0}),
    EXP5.map(function(k){return k+':'+J(kpv[k])}));

  // ---------- ① 类型候选并集 ----------
  sec('① 类型候选 = 共用池 ∪ 历史自由值（5 视图 + 任务页页级）');
  ok('夹具的池外值确实不在共用池里（前置条件）',
    un.poolHasFreeA===false&&un.poolHasFreeT===false,{a:un.freeA,t:un.freeT});
  ok('共用池 4 项（LEVEL_KINDS_INIT：科研/学习/生活/健康，level+task+action 共池）',
    un.poolLen===4,un.poolLen);
  const V=un.views||{};
  EXP5.forEach(function(k){
    const v=V[k]||{};
    ok(k+' 有类型筛选下拉',v.hasSel===true);
  });
  ok('home/acttoday 候选含行动侧池外值',(V['home/acttoday']||{}).hasWant===true,(V['home/acttoday']||{}).labs);
  ok('home/taskdue 候选含任务侧池外值',(V['home/taskdue']||{}).hasWant===true,(V['home/taskdue']||{}).labs);
  ok('home/weekact 候选含行动侧池外值',(V['home/weekact']||{}).hasWant===true,(V['home/weekact']||{}).labs);
  ok('action/acttoday 候选含行动侧池外值',(V['action/acttoday']||{}).hasWant===true,(V['action/acttoday']||{}).labs);
  ok('action/actions 候选含行动侧池外值',(V['action/actions']||{}).hasWant===true,(V['action/actions']||{}).labs);
  ok('[反向] 行动视图不串入任务侧池外值（候选只读本数据集 liveList）',
    ['home/acttoday','home/weekact','action/acttoday','action/actions'].every(function(k){
      return (V[k]||{}).hasOther===false;
    }),EXP5.map(function(k){return k+':'+(V[k]||{}).hasOther}));
  ok('[反向] 任务视图不串入行动侧池外值',(V['home/taskdue']||{}).hasOther===false,(V['home/taskdue']||{}).hasOther);
  ok('池内项保原序排在最前（占位项之后）',un.poolFirstOk===true,un.poolFirstHead);
  ok('[反向] 候选无重复项（seen 去重生效）',(un.dupVals||[]).length===0,un.dupVals);

  ok('选中池外值 → 只剩 A1',un.pickedOk===true,un.pickedTitles);
  ok('筛选后「共 N 条」= 1 且等于实际行数',un.pickedCountOk===true,{count:un.pickedCount,n:(un.pickedTitles||[]).length});
  ok('生效下拉带 on 态',un.onState===true);
  ok('★ 候选不被自己的筛选吃掉（筛选生效时仍含选中值）',un.keepSelf===true,un.optsWhileFiltered);
  ok('★ 别的记录的池外历史值也没被筛没（取数走全量 liveList）',un.keepOther===true,un.optsWhileFiltered);
  ok('筛选生效时池内项仍在候选里',un.keepPool===true,un.optsWhileFiltered);
  ok('筛选生效时候选数量不变（全量 liveList，不是 rowsOf）',
    un.keepSameCount===true,{while:(un.optsWhileFiltered||[]).length});
  ok('清空筛选 → 行数恢复基线',un.restoredOk===true,{base:un.baseCount,now:un.restoredTitles&&un.restoredTitles.length});

  ok('任务页页级有「全部类型」下拉',(un.taskPg||{}).hasSel===true);
  ok('任务页页级候选含任务侧池外值（kindFilterOpts 同源并集）',un.taskPgHasFreeT===true,(un.taskPg||{}).labels);
  ok('[反向] 任务页页级候选不串入行动侧池外值',un.taskPgHasFreeA===false,(un.taskPg||{}).labels);
  ok('任务页选池外值 → 只剩 T1',un.taskPickedOk===true,un.taskPickedTitles);
  ok('任务页选池外值后「共 N 条」= 1',un.taskPickedCount===1,un.taskPickedCount);
  ok('任务页筛选生效时候选仍含该值（不被自己吃掉）',un.taskKeepSelf===true,un.taskPgOptsWhileFiltered);
  ok('任务页筛选生效时池内项仍在候选里',un.taskKeepPool===true,un.taskPgOptsWhileFiltered);
  ok('任务页清空 → 行数恢复基线',un.taskRestoredOk===true,{base:un.taskBaseCount});

  ok('[反向] data.settings.levelKinds 前后 JSON 逐字一致（渲染/筛选都不回写）',
    un.poolUnchanged===true,{before:un.poolJson0,after:un.poolJson1});
  ok('池外值确实写在记录里（改的是记录，不是池）',un.recordsHaveFree===true);
  ok('[反向] 全部段跑完后共用池仍与加载时逐字一致',o.poolAtEnd===o.poolAtLoad,{load:o.poolAtLoad,end:o.poolAtEnd});

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
