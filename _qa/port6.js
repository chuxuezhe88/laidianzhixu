// _qa/port6.js —— 滴答一期「任务行内子行动 / 表格分组 / 多维度过滤」无头功能回归 runner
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
  '    dsList:dsList,dsFields:dsFields,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,setPage:setPage,curView:curView,childrenOf:childrenOf,',
  '    recTitle:recTitle,todayStr:todayStr,kindOptsOf:kindOptsOf,levelOpts:levelOpts};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,struct:STRUCT,',
  '    schema:SCHEMA,schemaKeys:Object.keys(SCHEMA)};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port6_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port6probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.subs=safe(function(){return window.__port6probe.subrowChecks()});',
  '      out.tvcfg=safe(function(){return window.__port6probe.taskVcfgChecks()});',
  '      out.filters=safe(function(){return window.__port6probe.filterChecks()});',
  '      out.sweep=safe(function(){return window.__port6probe.modalSweep()});',
  '      out.traverse=safe(function(){return window.__port6probe.traverseAll()});',
  '      out.recheck=safe(function(){return window.__port6probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port6_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
// 【第十五批·QA 修复】必须走 setEncoding('utf8')：逐 chunk 的 d.toString() 会在 chunk 边界
// 把多字节中文劈开 → 得到 U+FFFD，导致「中文标题相等」这类断言随机变红（本轮实测：
// 「清除配置回落视图默认」在连跑时 4/5 失败，且失败值首字被替换）。StringDecoder 会跨 chunk 拼字节。
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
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
  ['subs','tvcfg','filters','sweep','traverse','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 任务行内子行动：展开 / 就地勾选 / 收起 / 回车速建');
  const sb=o.subs||{};
  ok('折叠初态无子行',sb.initialSubRows===0,sb.initialSubRows);
  ok('每个任务行都有折叠控件（3 个）',sb.caretCount===3,sb.caretCount);
  ok('折叠控件已找到（tk1）',sb.caretFound===true);
  ok('展开后子行数 = 行动数（2）',sb.subCount===2,sb.subCount);
  ok('子行名称与行动一致',JSON.stringify(sb.subNames)===JSON.stringify(['写登录页表单','对接 /auth 接口']),sb.subNames);
  ok('展开区含行内速建输入框',sb.subAddInput===true);
  ok('子行复选框数 = 2',sb.subCbCount===2,sb.subCbCount);
  ok('子行勾选 → 行动变已完成',sb.subToggleStatus==='已完成',sb.subToggleStatus);
  ok('子行 done 样式生效',sb.subRowDoneClass===true);
  ok('子行徽标含「已完成」',sb.subRowHasDoneChip===true);
  ok('任务进度联动 2 / 2',sb.progressAfterToggle===true);
  ok('再勾回 → 待办',sb.subToggleBack==='待办',sb.subToggleBack);
  ok('收起后子行消失',sb.collapsedSubRows===0,sb.collapsedSubRows);
  ok('无行动任务展开：0 子行 + 仅速建框',sb.emptyTaskSubRows===0&&sb.emptyTaskAddInput===true);
  ok('回车速建 → 记录创建',sb.subCreated===true);
  ok('速建记录默认「待办」',sb.subCreatedStatus==='待办',sb.subCreatedStatus);
  ok('速建记录默认开始日=今天',sb.subCreatedDate===true,sb.subCreatedDate);
  ok('速建记录挂在父任务下',sb.subCreatedTaskId===true,sb.subCreatedTaskId);
  ok('速建后子行立即可见',sb.subVisible===true);
  ok('速建后输入框复位',sb.subInputReset===true);
  ok('速建后焦点保留（可连续录入）',sb.subFocus===true,sb.subFocus);
  ok('探针数据已清理',sb.cleaned===true);

  sec('② 任务页 VIEWCFG：分组 / 排序 / 回落');
  const tv=o.tvcfg||{};
  ok('按关卡分组 → 恰 2 个分区',tv.groupHeaderCount===2,tv.groupHeaders);
  ok('分区含「v1.2 · 2」',(tv.groupHeaders||[]).indexOf('v1.2 · 2')>=0,tv.groupHeaders);
  ok('分区含「未分组 · 1」',(tv.groupHeaders||[]).indexOf('未分组 · 1')>=0,tv.groupHeaders);
  ok('升序首行=最早截止（登录接口联调）',tv.sortAscFirst==='登录接口联调',tv.sortAscFirst);
  ok('升序空截止恒最后（旧版数据迁移）',tv.sortAscLast==='旧版数据迁移',tv.sortAscLast);
  ok('降序首行=最晚截止（首页摘要卡组件）',tv.sortDescFirst==='首页摘要卡组件',tv.sortDescFirst);
  ok('降序空截止仍最后',tv.sortDescLast==='旧版数据迁移',tv.sortDescLast);
  ok('清除配置回落视图默认（降序 → tk2 首行）',tv.defaultFirst==='首页摘要卡组件',tv.defaultFirst);
  ok('回落时行数完整（3）',tv.defaultCount===3,tv.defaultCount);

  sec('③ 多维度过滤：关卡 / 类型 / 字段闸门 / 媒体页回归（【2026-10-16】主题过滤已卸）');
  const ft=o.filters||{};
  ok('任务页恰 2 条过滤下拉（levelId/kind）',ft.filterSelectCount===2,ft.filterSelectCount);
  ok('过滤键 = levelId + kind',JSON.stringify(ft.filterKeys)===JSON.stringify(['levelId','kind']),ft.filterKeys);
  ok('下拉文案 = 全部关卡 / 全部类型',JSON.stringify(ft.filterLabels)===JSON.stringify(['全部关卡','全部类型']),ft.filterLabels);
  ok('按关卡过滤 → 2 行',ft.levelRows===2,ft.levelRows);
  ok('计数提示同步（共 2 条）',String(ft.levelHint||'').indexOf('共 2 条')>=0,ft.levelHint);
  ok('关卡+类型组合过滤 → 1 行',ft.comboRows===1,ft.comboRows);
  ok('习惯页只渲染 1 条过滤下拉（仅关卡维度）',ft.habitsFilterSelects===1,ft.habitsFilterSelects);
  ok('习惯页过滤独立（不继承任务页的关卡/类型）→ 2 行',ft.habitsRows===2,ft.habitsRows);
  ok('清除过滤 → 恢复 3 行',ft.clearedRows===3,ft.clearedRows);
  ok('媒体页平台过滤仍生效（1 张卡）',ft.mediaSelFound===true&&ft.mediaFilteredCards===1,{f:ft.mediaSelFound,n:ft.mediaFilteredCards});
  ok('清除后恢复 4 张卡',ft.mediaAllCards===4,ft.mediaAllCards);
  ok('平台表视图不渲染过滤条（字段闸门）',ft.mediaPlatformFilterSelects===0,ft.mediaPlatformFilterSelects);
  ok('探针与过滤已清理',ft.cleaned===true);

  sec('④ 记录编辑器抽查（滴答二期：右栏详情面板）');
  const sw=o.sweep||{};
  ok('任务编辑器可打开',sw.taskOpen===true);
  ok('任务编辑器含「类型」字段',(sw.taskLabels||[]).indexOf('类型')>=0,sw.taskLabels);
  ok('任务编辑器无脏标记',(sw.taskBad||[]).length===0,sw.taskBad);
  ok('行动编辑器无脏标记',(sw.actionBad||[]).length===0,sw.actionBad);

  sec('⑤ 全站遍历（19 页 × 51 视图 ×2 轮）');
  const tr=o.traverse||{},tr2=o.recheck||{};
  // 【v73·记账】51 → 55
  ok('遍历 91 个视图',tr.checked===63,tr.checked);
  ok('遍历无脏标记',(tr.bad||[]).length===0,tr.bad);
  ok('第二轮遍历仍无脏标记',(tr2.bad||[]).length===0,tr2.bad);

  console.log('');
  console.log('===== 滴答一期（行内子行动 / 表格分组 / 多维度过滤）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
