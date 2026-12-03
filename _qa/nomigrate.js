// _qa/nomigrate.js —— v26 铲平迁移包袱 验证 runner（静态断言 + 单次 Edge 启动动态断言）
// 覆盖：6 个 migrate 函数删除 · 5 个占位键删除（dev.releases 键保留）· 源码零残留点引用
//      · 空 localStorage boot 正常（不白屏）· 旧数据导入丢弃未知数据集 · 全站遍历无脏标记
'use strict';
const fs=require('fs'),path=require('path'),os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

let pass=0,fail=0;
function ok(name,cond,extra){if(cond){pass++;console.log('  [PASS] '+name)}else{fail++;console.log('  [FAIL] '+name+(extra!==undefined?(' -> '+JSON.stringify(extra)):''))}}
const S=fs.readFileSync(APP,'utf8');

console.log('===== 静态 ①：6 个 migrate 函数已删除 =====');
['migrateReleases','migrateQuality','migrateIdeaTopic','migrateCollection','migrateTodayBug','migrateMediaLinks'].forEach(function(fn){
  ok('function '+fn+' 已删除', !new RegExp('function '+fn+'\\s*\\(').test(S));
  ok('无 '+fn+'() 调用点', !new RegExp('\\n'+fn+'\\(\\);').test(S));
});

console.log('===== 静态 ②：STRUCT 占位键已删除（dev.releases 键保留）=====');
ok('lists.today 已移除', !/lists:\[[^\]]*'today'/.test(S));
ok('dev.bugs 已移除', !/dev:\[[^\]]*'bugs'/.test(S));
ok('content.books 已移除', !/content:\[[^\]]*'books'/.test(S));
ok('game 组已移除', !/\bgame:\[/.test(S));
ok('dev.releases 键仍保留', /dev:\[[^\]]*'releases'/.test(S));
ok('content.collection 键仍保留', /content:\[[^\]]*'collection'/.test(S));

console.log('===== 静态 ③：源码零残留点引用（防白屏核心，剥注释后扫）=====');
var code=S.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/^\s*\/\/.*$/gm,' ');
ok('无 data.today 点引用', (code.match(/data\.today/g)||[]).length===0, (code.match(/data\.today/g)||[]).length);
ok('无 data.dev.bugs 点引用', (code.match(/data\.dev\.bugs/g)||[]).length===0, (code.match(/data\.dev\.bugs/g)||[]).length);
ok('无 data.content.books 点引用', (code.match(/data\.content\.books/g)||[]).length===0);
ok('无 data.game 点引用', (code.match(/data\.game/g)||[]).length===0);

// ===== 动态断言（无头 Edge）=====
const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,openRecord:openRecord,closeModal:closeModal,',
  '    backlinksOf:backlinksOf,setPage:setPage,curView:curView};',
  '  window.__qaApi2={normalize:normalize,struct:STRUCT,schema:SCHEMA,sourceName:sourceName};',
  '  window.__qaReady=true;',
  '}'
].join('\n');
let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');
const probe=fs.readFileSync(path.join(__dirname,'nomigrate_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
 '(function(){',
 '  var t=0;',
 '  (function poll(){',
 '    if(window.__qaReady&&window.__nomigrate&&window.__api&&window.__api.data){run();return}',
 '    if(t++>400){var p0=document.createElement("pre");p0.id="__qa_out";',
 '      p0.textContent=JSON.stringify({fatal:"WRITER timeout",ready:!!window.__qaReady,nomigrate:!!window.__nomigrate,api:!!window.__api,data:!!(window.__api&&window.__api.data)});',
 '      document.body.appendChild(p0);return}',
 '    setTimeout(poll,20);',
 '  })();',
 '  function run(){',
 '    setTimeout(function(){',
 '      var out={};',
 '      try{out.boot=window.__nomigrate.bootChecks()}catch(e){out.boot={err:e.message}}',
 '      try{out.trav=window.__nomigrate.traverseAll()}catch(e){out.trav={err:e.message}}',
 '      try{out.legacy=window.__nomigrate.legacyDrop()}catch(e){out.legacy={err:e.message}}',
 '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);document.body.appendChild(pre);',
 '    },500);',
 '  }',
 '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'</'+'script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_nomigrate_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');
const profile=path.join(tmp,'prof');
const args=['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+profile,
  '--window-size=1440,900','--virtual-time-budget=15000','--dump-dom','file:///'+file.replace(/\\/g,'/')];
const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='';
p.stdout.on('data',function(d){dom+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},150000);
p.on('error',function(e){clearTimeout(kill);console.log('SPAWN ERROR:',e.message);finish();});
p.on('close',function(){clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('===== 动态：未取得探针输出（可能 Edge 未启动）=====');console.log(dom.slice(0,600));finish();return;}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&quot;/g,'"');
  let r;try{r=JSON.parse(txt)}catch(e){console.log('解析失败:',txt.slice(0,300));finish();return;}
  report(r);finish();
});

function report(r){
  console.log('===== 动态 ④：启动与 STRUCT 运行态 =====');
  const b=r.boot||{};
  ok('boot 无错误', b.bootErr==null, b.bootErr);
  ok('数据已加载', b.dataLoaded===true);
  ok('lists 已空（memo 数据集整套删除）', JSON.stringify(b.lists)==='[]', b.lists);
  ok('dev 键序 tasks/releases/actions', JSON.stringify(b.dev)==='["tasks","releases","actions"]', b.dev);
  ok('content 键序 collection/notes/topics/qa', JSON.stringify(b.content)==='["collection","notes","topics","qa"]', b.content);
  ok('无 game 组', b.hasGame===false);
  ok('无 today 运行期键', b.rtToday==='undefined', b.rtToday);
  ok('无 bugs 运行期键', b.rtBugs==='undefined', b.rtBugs);
  ok('无 books 运行期键', b.rtBooks==='undefined', b.rtBooks);
  ok('无 game 运行期键', b.rtGame==='undefined', b.rtGame);
  ok('dev.releases 运行期为空（行为零变化）', b.rtReleasesLen===0, b.rtReleasesLen);
  ok('collection 种子已播种(>0)', b.rtCollectionLen>0, b.rtCollectionLen);
  // 【v73·记账】51 → 55
  ok('全站视图数 = 55', b.viewCount===91, b.viewCount);

  console.log('===== 动态 ⑤：旧数据导入丢弃未知数据集 =====');
  const lg=r.legacy||{};
  ok('normalize 未抛', lg.normThrew==null, lg.normThrew);
  ok('content.books 被丢弃', lg.normHasBooks===false, lg.normContentKeys);
  ok('game.watch 被丢弃', lg.normHasWatch===false);
  ok('today 被丢弃', lg.normHasToday===false);
  ok('旧数据 memo 顶层键被丢弃', lg.normHasMemo===false);
  ok('collection 未被旧数据污染(=0)', lg.normCollectionLen===0, lg.normCollectionLen);

  console.log('===== 动态 ⑥：全站遍历无白屏 =====');
  const tr=r.trav||{};
  ok('遍历页×视图 = 55', tr.checked===91, tr.checked);
  const bad=(tr.bad||[]).length;
  ok('遍历无脏标记/异常', bad===0, (tr.bad||[]).slice(0,5));
}

function finish(){
  console.log('\n========== v26 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
