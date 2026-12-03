// _qa/qa_v72_ind.js —— 【v72 终验·独立复测】不复用 v72_probe.js 的任何断言
// 目的：证伪工程师自报的 41/46、7 个新维度、五形态、按钮对调、设置去重、三处守恒。
// 用法：node _qa/qa_v72_ind.js [section]
//       RAW=1 打印原始 JSON
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');
const ONLY=process.argv[2]||'';

const FIELDS=[
  'data','ui','PAGES','refreshAll','setPage','viewBodyHTML','toolbarHTML','bodyHTML','rowsOf','curView',
  'liveList','dsList','dsFields','fieldByKey','fieldOpts','recTitle','DATE_F','SCHEMA',
  'QUAL_TIERS','QUAL_WEIGHT','qualRank','qualValue','qualTierProgress','qualLevelCount','qualRaw',
  'qualityHTML','achieveHTML','tblHTML','groupHTML','boardHTML','calendarHTML','galleryHTML','defaultCols',
  'vfilterAllowed','vfilterBarHTML','vfilterDimsOf','vfilterOf','vfilterCount','setVfilter','clearVfilter','emptyText',
  'vmodeOf','setVmode','vmodeAllowed','canMode','modeHTML','modeBarHTML','boardFieldOf','calFieldOfOk',
  'VMODES','MODE_OPTS','pageForDs','viewForDs','pageOf','pageActionBtn','mainCardAction','pageDsOf',
  'setAccountHTML','setAboutHTML','settingsHTML','recordCreatable','mobileViewOn','quickCreatable',
  'QUICK_OPTS','MOBILE_CREATE','newRecForDs','openRecord','closeModal','closeDetail','setSetting','setTabOf'
];
const API='function __qaExpose(){\n  window.__api={'+
  FIELDS.map(function(f){return f+':(typeof '+f+'==="undefined"?null:'+f+')'}).join(',\n    ')+
  '};\n  window.__qaReady=true;\n}';

let s=fs.readFileSync(APP,'utf8');
if(s.indexOf('/* QA-EXPOSE-ANCHOR */')<0)throw new Error('QA 锚点缺失：页面里的 QA-EXPOSE-ANCHOR 标记不见了');
s=s.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');

const FIXED_MS=1767232800000;
const STUB='<script>(function(){'+
  'var Real=Date,FIXED='+FIXED_MS+';'+
  'function Fake(){'+
  '  if(!(this instanceof Fake))return Real.apply(null,arguments);'+
  '  if(arguments.length===0)return new Real(FIXED);'+
  '  return new (Function.prototype.bind.apply(Real,[null].concat(Array.prototype.slice.call(arguments))))();'+
  '}'+
  'Fake.now=function(){return FIXED};'+
  'Fake.parse=Real.parse;Fake.UTC=Real.UTC;Fake.prototype=Real.prototype;'+
  'var seed=20260101;Math.random=function(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};'+
  'window.Date=Fake;'+
  '})();<'+'/script>';
// 【v87】首帧脚本已改为「先读主题偏好再落属性」（v84 颜色三态），旧锚点失效 → 与 v73/v74 同步
const STUB_ANCHOR='<script>try{var TK=';
if(s.indexOf(STUB_ANCHOR)<0)throw new Error('stub anchor not found');
s=s.replace(STUB_ANCHOR,STUB+STUB_ANCHOR);

const probe=fs.readFileSync(path.join(__dirname,'qa_v72_ind_probe.js'),'utf8');
if(s.indexOf('</body>')<0)throw new Error('</body> anchor not found');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;var ONLY='+JSON.stringify(ONLY)+';',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__qaind&&window.__api&&window.__api.data){run();return}',
  '    if(t++>500)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      var S=window.__qaind.sections;',
  '      Object.keys(S).forEach(function(k){',
  '        if(ONLY&&ONLY!==k)return;',
  '        try{out[k]=S[k]()}catch(e){out[k]=[{ok:false,name:"SECTION 异常: "+e.message,extra:(e.stack||"").split("\\n").slice(0,6)}]}',
  '      });',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },800);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_qaind_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900',
  '--virtual-time-budget=90000','--dump-dom','file:///'+file.replace(/\\/g,'/')],
  {stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');p.stdout.on('data',function(d){dom+=d});
p.stderr.setEncoding('utf8');p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},480000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''));process.exit(1)});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,600));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1500));process.exit(1)}
  if(process.env.RAW)console.log(JSON.stringify(o,null,1));
  report(o);
});

function report(o){
  let pass=0,fail=0;
  Object.keys(o).forEach(function(sec){
    console.log('===== '+sec+' =====');
    (o[sec]||[]).forEach(function(r){
      if(r.ok){pass++;console.log('  [PASS] '+r.name+(r.extra!==undefined&&r.extra!==null?'  {'+JSON.stringify(r.extra)+'}':''))}
      else{fail++;console.log('  [FAIL] '+r.name+(r.extra!==undefined&&r.extra!==null?(' -> '+JSON.stringify(r.extra)):''))}
    });
  });
  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
