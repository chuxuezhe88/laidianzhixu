// _qa/port15.js —— 【2026-10-16】行动增强（第九批·第一回）无头回归 runner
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
  '    recTitle:recTitle,todayStr:todayStr,newRecForDs:newRecForDs,quickAddCommit:quickAddCommit};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port15_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port15probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.board=safe(function(){return window.__port15probe.boardChecks()});',
  '      out.table=safe(function(){return window.__port15probe.tableChecks()});',
  '      out.defs=safe(function(){return window.__port15probe.defaultChecks()});',
  '      out.daily=safe(function(){return window.__port15probe.dailyChecks()});',
  '      out.toggle=safe(function(){return window.__port15probe.toggleChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port15_'+Date.now());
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
  ['board','table','defs','daily','toggle'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 行动看板：五列 + 推进链 + 完成日期联动');
  const b=o.board||{};
  ok('看板容器渲染',b.boardExists===true);
  ok('恰 5 列（状态五态）',b.colCount===5,b.colCount);
  ok('列标签 = 待办/推进中/暂停/已完成/放弃',
     JSON.stringify(b.colLabels)===JSON.stringify(['待办','推进中','暂停','已完成','放弃']),b.colLabels);
  ok('卡片渲染（按 boardBy=status 分列）',b.cardFound===true);
  ok('卡片元信息含状态与优先级',/待办/.test(b.cardMeta||'')&&/P1/.test(b.cardMeta||''),b.cardMeta);
  ok('待办卡片的推进按钮 = 「推进到推进中」',b.advText1==='推进到推进中',b.advText1);
  ok('点击推进 → 状态变「推进中」',b.step1==='推进中',b.step1);
  ok('推进中不写完成日期（仅完成时写）',b.step1Date==='',b.step1Date);
  ok('按钮变为「推进到已完成」',b.advText2==='推进到已完成',b.advText2);
  ok('再推进 → 状态变「已完成」',b.step2==='已完成',b.step2);
  ok('推进到已完成 → 完成日期=执行当天',b.step2Date===b.today,{got:b.step2Date,exp:b.today});
  ok('链末端不再渲染推进按钮',b.step2HasAdv===false);
  ok('看板无脏标记',(b.bad||[]).length===0,b.bad);

  sec('② 行动表格：详细字段列 + 勾选列');
  const t=o.table||{};
  ok('表格渲染',t.tblExists===true);
  ok('表头含全部详细字段（所属任务/状态/优先级/开始日/截止日/完成日期/类型/所属属性/关联日报）',
     ['所属任务','状态','优先级','开始日','截止日','完成日期','类型','所属属性','关联日报'].every(function(h){return (t.headers||[]).indexOf(h)>=0}),t.headers);
  ok('行数 = 行动记录数',t.rows===t.expectRows,{got:t.rows,exp:t.expectRows});
  ok('勾选列存在（表头图标 + 行内 checkbox）',t.hasCheckCol===true&&t.hasCheckboxes===true);
  ok('「关联日报」单元格显示名称（日报 · …）',t.rendersDailyLabel===true);
  ok('「关联日报」不显示原始 id',t.noRawDailyId===true);
  ok('表格无脏标记',(t.bad||[]).length===0,t.bad);

  sec('③ 新建默认：status=待办（全局新建 + 输入条两路径）');
  const d=o.defs||{};
  ok('全局新建（newRecForDs → viewForDs）成功',d.newRecAdded===true);
  ok('全局新建的行动 status=待办',d.newRecStatus==='待办',d.newRecStatus);
  ok('输入条快速添加成功',d.quickAdded===true);
  ok('快速添加的行动 status=待办',d.quickStatus==='待办',d.quickStatus);

  sec('④ 关联日报：select 下拉（非芯片）');
  const dd=o.daily||{};
  ok('面板中为 select 下拉',dd.selExists===true);
  ok('下拉选中当前值',dd.selMatch===true,{sel:dd.selValue});
  ok('选项含「日报 · 」名称',dd.selHasLabel===true);
  ok('无 tags 芯片残留',dd.noChip===true);
  ok('存在第二个日报（自动建今日日报）',dd.hasSecondDaily===true);
  ok('改选 → 写单值',dd.changed===true,dd.changed);
  ok('还原成功',dd.restored===true);
  ok('面板无脏标记',(dd.bad||[]).length===0,dd.bad);

  sec('⑤ 勾选联动：完成日期=执行当天 / 取消清空');
  const g=o.toggle||{};
  ok('表格中勾选框存在',g.cbFound===true);
  ok('勾选 → 状态=已完成',g.onStatus==='已完成',g.onStatus);
  ok('勾选 → 完成日期=执行当天',g.onDate===g.today,{got:g.onDate,exp:g.today});
  ok('取消勾选 → 状态=待办',g.offStatus==='待办',g.offStatus);
  ok('取消勾选 → 完成日期清空',g.offDate==='',g.offDate);
  ok('页面无脏标记',(g.bad||[]).length===0,g.bad);

  console.log('');
  console.log('===== 行动增强（第九批·第一回）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
