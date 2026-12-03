// _qa/port12.js —— 第八批·第五回 无头回归 runner（番茄钟独立模块 / 选项默认空 / VCFG 全站开放）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

// 暴露：常规 api + 番茄钟 fc 族 + vcfg 写入
const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    recTitle:recTitle,todayStr:todayStr,findById:findById,labelOf:labelOf};',
  '  window.__qaFc={fcState:fcState,fcStart:fcStart,fcPause:fcPause,fcFinish:fcFinish,',
  '    fcReset:fcReset,fcSetMode:fcSetMode,fcElapsed:fcElapsed};',
  '  window.__qaVcfg={setVcfg:setVcfg,vcfgOf:vcfgOf};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port12_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port12ready&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.render=safe(function(){return window.__port12probe.focusRenderChecks()});',
  '      out.flow=safe(function(){return window.__port12probe.focusFlowChecks()});',
  '      out.mode=safe(function(){return window.__port12probe.focusModeChecks()});',
  '      out.empty=safe(function(){return window.__port12probe.emptyOptChecks()});',
  '      out.vcfg=safe(function(){return window.__port12probe.vcfgAllChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port12_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=20000',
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
  ['render','flow','mode','empty','vcfg'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),(o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):''))));
  });

  // ===== ① 番茄钟 =====
  sec('① 番茄钟模块：独立页 + 计时器渲染');
  const r=o.render||{};
  ok('focus 页已注册',r.pageFound===true);
  ok('视图标签 = 专注,记录',(r.tabLabels||[]).join(',')==='专注,记录',r.tabLabels);
  ok('计时器外壳渲染',r.hasWrap===true);
  ok('两模式按钮 番茄计时/正计时',(r.modeBtns||[]).join(',')==='番茄计时,正计时',r.modeBtns);
  ok('默认番茄模式高亮',r.pomoOn===true);
  ok('时钟显示 45:00（截图同款）',r.clock==='45:00',r.clock);
  ok('初始按钮 = 开始',(r.btnTexts||[]).join(',')==='开始',r.btnTexts);
  ok('关联下拉存在',r.hasLinkSel===true);
  ok('关联首项 = 不关联（空值）',r.linkFirstValue===''&&/(不关联)/.test(r.linkFirstText||''),{v:r.linkFirstValue,t:r.linkFirstText});
  ok('关联下拉含 行动 分组',(r.linkGroups||[]).indexOf('行动')>=0,r.linkGroups);
  ok('关联下拉含 打卡 分组',(r.linkGroups||[]).indexOf('打卡')>=0,r.linkGroups);
  ok('今日专注行渲染',/今天已专注/.test(r.todayLine||''),r.todayLine);
  ok('概览卡四指标 = 今日番茄/今日专注/总番茄/总专注',
     (r.ovTitles||[]).join(',')==='今日番茄,今日专注,总番茄,总专注',r.ovTitles);
  ok('概览卡无脏标记',(r.bad||[]).length===0,r.bad);

  sec('④ 计时流程：结束落记录（行动关联）');
  const f=o.flow||{};
  ok('结束 → 新增 1 条记录',f.added===1,f.added);
  ok('分钟数 = 2（125 秒取整）',f.minutes===2,f.minutes);
  ok('日期 = 今天',f.dateToday===true);
  ok('startAt 形如 HH:MM',f.hasStart===true);
  ok('endAt 形如 HH:MM',f.hasEnd===true);
  ok('actionId 写对（关联行动）',f.actionLinked===true);
  ok('未误写 habitlogId',f.noHabitlog===true);
  ok('结束后时钟归零',f.clockAfter==='45:00',f.clockAfter);
  ok('结束后 elapsed 归零',f.elapsedAfter===0,f.elapsedAfter);
  ok('habitlog 关联：1 分钟记录写入',f.habitlinked===true&&f.added2===1,{h:f.habitlinked,a:f.added2});

  sec('⑤ 模式与边界：不足 1 分钟不记 / 拒绝计时中切换');
  const md=o.mode||{};
  ok('切换到正计时',md.modeStop==='stop',md.modeStop);
  ok('正计时时钟 = 00:00',md.clockStop==='00:00',md.clockStop);
  ok('不足 1 分钟不落记录',md.shortNotRecorded===true);
  ok('已复位后模式可切回番茄',md.modeBack==='pomo',md.modeBack);

  // ===== ② 空选项 =====
  sec('② 空选项：未选择 → 显示空白（不假显示第一项）');
  const e=o.empty||{};
  ok('面板落在 #detailPanel（宽屏）',e.hostIsDetail===true);
  ok('status 首项 = 空值',e.status&&e.status.v===''&&e.status.cur==='',e.status);
  ok('status 空项被选中',e.status&&e.status.sel===true,e.status);
  ok('priority 首项 = 空值且选中',e.priority&&e.priority.v===''&&e.priority.sel===true,e.priority);
  ok('levelId 首项 = 空值且选中',e.levelId&&e.levelId.v===''&&e.levelId.sel===true,e.levelId);
  ok('[对照] 有值字段 status=已完成 → 选中值正确',e.statusValued&&e.statusValued.cur==='已完成',e.statusValued);
  ok('无脏标记',(e.bad||[]).length===0,e.bad);

  // ===== ③ VCFG 全站 =====
  sec('③ VCFG 全站开放：有 ds 即有配置条 + 排序/分组生效');
  const v=o.vcfg||{};
  ok('level/board（原白名单外）出现配置条',v.boardHasBar===true);
  ok('配置条 = 分组+排序两个 select',v.boardSelCount===2,v.boardSelCount);
  ok('分组候选从 SCHEMA 派生（含 status/类型等）',
     (v.boardOptions||[]).indexOf('不分组')>=0&&(v.boardOptions||[]).length>=3,(v.boardOptions||[]).slice(0,8));
  ok('review/prog（无 ds 面板）不出配置条',v.stateHasBar===false);
  ok('quality/list（原白名单外）出现配置条',v.qualHasBar===true);
  ok('视图引用找到（level/list）',v.viewFound===true);
  ok('排序配置写入 ui.vcfg',/\"sortBy\":\"name\"/.test(v.vcfgStored||''),v.vcfgStored);
  ok('排序生效：首行 = 名称最大者',!!v.expectFirstName&&(v.firstRow||'').indexOf(v.expectFirstName)>=0,{first:v.firstRow,expect:v.expectFirstName});
  ok('分组生效：表内分组头行 ≥2',v.grouprows>=2,v.grouprows);
  ok('清除后：分组头行消失',v.grouprowsAfterClear===0,v.grouprowsAfterClear);
  ok('清除后：ui.vcfg 复位为空配置',v.vcfgAfterClear==='{}'||/\"groupBy\":\"\"/.test(v.vcfgAfterClear||''),v.vcfgAfterClear);
  ok('无脏标记',(v.bad||[]).length===0,v.bad);

  console.log('');
  console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
