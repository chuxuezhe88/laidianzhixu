// _qa/port16.js —— 【2026-10-16】第九批·第二回无头回归 runner
// （打卡拆分 / 完成联动自动关联日报 / 看板接入 VCFG）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    recTitle:recTitle,todayStr:todayStr,pageForDs:pageForDs,viewForDs:viewForDs};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port16_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port16probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
      // 【v86 退役】拆页段：v77 已把「打卡」页合回 action，拆页结构不复存在。
      //   字段留空对象，段异常检查与 ① 段都随之退役。
      '      out.split={};',
  '      out.link=safe(function(){return window.__port16probe.linkDailyChecks()});',
  '      out.bv=safe(function(){return window.__port16probe.boardVcfgChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port16_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.on('data',function(d){dom+=d.toString()});
p.stderr.on('data',function(d){err+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['split','link','bv'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 拆页：导航两模块 + checkin 页结构 + pageForDs 跳过日历');
  // 【v86 退役】① 拆页段：v77 已把「打卡」页合回 action 页（PAGE_ALIAS.checkin → action），
  //   ① 段的 14 条断言（侧栏两项 / checkin 页 2 标签 / 概览卡 / pageForDs→checkin）
  //   全部指向已不存在的结构。替代覆盖：
  //     · action 页 6 视图 + act_logs 打卡表 → data.js 的 [v85] 视图键序断言
  //     · PAGE_ALIAS 合并 → data.js 的 [v77] PAGE_ALIAS 断言
  //     · pageForDs(habitlog) → port23 的 pageForDs 段（v108 起为 habit/hab_logs）
  //   ②③ 两段（完成联动日报 / 看板 VCFG）仍然有效，继续保留。
  sec('② 完成联动：完成日期 + 关联日报自动挂当日日报（表格两列可见）');
  const l=o.link||{};
  ok('今日日报存在（boot 自动建）',l.hasTodayDaily===true);
  ok('勾选 → 完成日期=执行当天',l.onDate===l.today,{got:l.onDate,exp:l.today});
  ok('勾选 → 关联日报=当日日报（自动）',l.onDaily===l.todayDailyId,{got:l.onDaily,exp:l.todayDailyId});
  ok('表格「完成日期」列显示 MM-DD',l.rowShowsDate===true,(l.rowText||'').slice(0,140));
  ok('表格「关联日报」列显示「日报 · …」',l.rowShowsDaily===true,(l.rowText||'').slice(0,140));
  ok('取消勾选 → 完成日期清空',l.offDate==='',l.offDate);
  ok('取消勾选 → 关联日报成对清空',l.offDaily==='',l.offDaily);
  ok('看板推进到已完成 → 状态=已完成',l.advStatus==='已完成',l.advStatus);
  ok('看板推进 → 完成日期=执行当天',l.advDate===l.today,{got:l.advDate,exp:l.today});
  ok('看板推进 → 关联日报=当日日报（与勾选同入口）',l.advDailyIsToday===true,{got:l.advDaily,exp:l.todayDailyId});
  ok('页面无脏标记',(l.bad||[]).length===0,l.bad);

  sec('③ 看板随右上角分组/排序自动变化');
  const b=o.bv||{};
  ok('默认 = 状态五列',b.defIsStatus===true,b.defLabels);
  // 【v71】四象限：列 = Ⅰ/Ⅱ/Ⅲ/Ⅳ 四档 + 未选择（v70 是 P0/P1/P2 三档 + 未选择）
  ok('分组=优先级 → 列变 Ⅰ/Ⅱ/Ⅲ/Ⅳ + 未选择',b.grpHasNone===true&&b.grpColCount===5,{labels:b.grpLabels});
  ok('  ↳ Ⅳ 列收敛到对应记录',b.p2HasD===true,b.p2Cards);
  ok('排序=优先级降序 → 列内 Ⅳ 在 Ⅱ 前（按 PRIO_RANK 数字比，不按字符串）',b.sortDescFirst===true,b.sortCards);
  ok('清空配置 → 回状态五列',b.resetIsStatus===true,b.resetLabels);
  ok('页面无脏标记',(b.bad||[]).length===0,b.bad);

  console.log('');
  console.log('===== 打卡拆分/自动关联/看板VCFG（第九批·第二回）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
