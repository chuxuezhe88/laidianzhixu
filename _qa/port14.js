// _qa/port14.js —— 【2026-10-16】图书馆四字段改单选 无头回归 runner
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
  '    recTitle:recTitle,todayStr:todayStr,sourceIdsMatch:sourceIdsMatch};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port14_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port14probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.norm=safe(function(){return window.__port14probe.normChecks()});',
  '      out.editor=safe(function(){return window.__port14probe.editorChecks()});',
  '      out.save=safe(function(){return window.__port14probe.saveChecks()});',
  '      out.src=safe(function(){return window.__port14probe.sourceLinkChecks()});',
  '      out.sweep=safe(function(){return window.__port14probe.sweepChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port14_'+Date.now());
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
  ['norm','editor','save','src','sweep'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① normalize 规整：四字段全为字符串（数组→首元素）');
  const n=o.norm||{};
  ok('收藏记录存在',n.count>=2,n.count);
  ok('四字段全部为字符串（缺失字段除外）',n.allStr===true);
  ok('多元素案例：「卡片笔记写作法」[tp1,tp3] → 首元素 tp1',n.cardFound===true&&n.cardIsTp1===true,n.cardTopic);
  ok('单元素案例：「漫长的季节」[tp3] → tp3',n.mlIsTp3===true);
  ok('空数组案例：「沙丘 2」[] → 空串',n.duneEmpty===true);

  sec('② 编辑器：四字段为 select 下拉（非芯片）');
  const e=o.editor||{};
  ok('主题标签 = select',e.hasTopicSel===true);
  ok('来源 = select',e.hasSourceSel===true);
  ok('关联任务 = select',e.hasTaskSel===true);
  ok('关联内容选题 = select',e.hasIdeaSel===true);
  ok('主题字段无芯片残留',e.noTopicChip===true);
  ok('来源字段无芯片残留',e.noSourceChip===true);
  ok('主题下拉选中当前值',e.topicSelMatch===true,{sel:e.topicSelVal});
  ok('下拉选项含名称（非空）',e.optHasName===true,e.optTexts);
  ok('对照：被引文献仍是芯片（tags 未动）',e.refStillChip===true);
  ok('面板无脏标记',(e.panelBad||[]).length===0,e.panelBad);

  sec('③ 保存：改选写单值字符串 / 清空写空串');
  const sv=o.save||{};
  ok('存在第二个主题（测试素材）',sv.hasTp2===true);
  ok('改选后写入字符串',sv.savedType==='string',sv.savedType);
  ok('改选后值 = 所选主题',sv.savedIsTp2===true);
  ok('清空后为空串（未选择=空）',sv.cleared===true);
  ok('还原成功',sv.restored===true);
  ok('面板无脏标记',(sv.bad||[]).length===0,sv.bad);

  sec('④ 来源反链：单值 sourceIdsMatch（"类型:id" 编码）');
  const sl=o.src||{};
  ok('笔记面板关联区出现「收藏」组',sl.hasCollEdge===true);
  ok('sourceIdsMatch 单值命中（字符串）',sl.unitSingle===true,sl.unitSingle);
  ok('sourceIdsMatch 数组命中（note 侧仍 tags）',sl.unitArray===true,sl.unitArray);
  ok('sourceIdsMatch 不命中（不同 id）',sl.unitMiss===false,sl.unitMiss);
  ok('sourceIdsMatch 空值不命中',sl.unitEmpty===false,sl.unitEmpty);
  ok('面板无脏标记',(sl.panelBad||[]).length===0,sl.panelBad);
  ok('收藏侧「来源」下拉选中 note:id',sl.sourceSelMatch===true,{v:sl.sourceSelVal});
  ok('探针数据已清理',sl.left===0,sl.left);

  sec('⑤ 页面扫描');
  const sw=o.sweep||{};
  ok('图书馆页无脏标记',(sw.libBad||[]).length===0,sw.libBad);
  ok('收藏面板无脏标记',(sw.panelBad||[]).length===0,sw.panelBad);

  console.log('');
  console.log('===== 图书馆四字段改单选结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
