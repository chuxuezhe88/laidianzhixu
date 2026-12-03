// _qa/v72.js —— 【v72】回归 runner（筛选放开 / 三渲染器取数 / 五形态 / 按钮对调 / 设置去重 / 三件守恒）
// 用法：node _qa/v72.js            跑全部 section
//       node _qa/v72.js takeData   只跑某段
//       RAW=1                     打印原始探针 JSON
//       QA_APP=副本.html          指向阶段副本 / 变异副本（不动主文件）
// ⚠️ 51 视图 auto 路径的逐字节等价由 _qa/v72fp.js 单独跑（那要拿基线文件对账），本 runner 不管。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');
const ONLY=process.argv[2]||'';

// 注入给探针的内部 API（只加读取/纯内存操作，不改业务行为）
// ⚠️ 每项都写成 `typeof X==='undefined'?null:X`：本 runner 要能跑在**各阶段副本**上
//   （阶段 3 的副本里还没有 vmodeOf / galleryHTML 等）。硬引用不存在的标识符会直接
//   ReferenceError → __qaReady 永不置位 → 探针静默超时，看起来像「跑挂了」而查不出原因。
const FIELDS=[
  'data','ui','PAGES','refreshAll','setPage','viewBodyHTML','toolbarHTML','bodyHTML','rowsOf',
  'curView','pageOf','liveList','dsList','recTitle','vfilterAllowed','vfilterBarHTML','vfilterDimsOf',
  'vfilterOf','vfilterCount','setVfilter','clearVfilter','dueStateOf','DATE_F','qualityHTML','achieveHTML',
  'groupableKeys','sortableKeys','fieldByKey','fieldOpts','pageForDs','viewForDs','pageActionBtn',
  'mainCardAction','setAccountHTML','setAboutHTML','settingsHTML','quickCreatable','pageDsOf',
  'vmodeOf','setVmode','vmodeAllowed','canMode','modeHTML','modeBarHTML','boardFieldOf','calFieldOfOk',
  'VMODES','MODE_OPTS','defaultCols','galleryHTML','boardHTML','calendarHTML','tblHTML','groupHTML',
  'emptyText','setSetting','APP_VERSION','VFILTER_EXTRA','qualRank','qualValue','QUAL_TIERS'
];
const API='function __qaExpose(){\n  window.__api={'+
  FIELDS.map(function(f){return f+':(typeof '+f+'==="undefined"?null:'+f+')'}).join(',\n    ')+
  '};\n  window.__qaReady=true;\n}';

let s=fs.readFileSync(APP,'utf8');
if(s.indexOf('/* QA-EXPOSE-ANCHOR */')<0)throw new Error('QA 锚点缺失：页面里的 QA-EXPOSE-ANCHOR 标记不见了');
s=s.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');

// 确定性桩：与 v72fp.js 同源，保证同一份页面在两次 run 里 uid/随机数/「现在时刻」一致
//   （routine 时间轴会渲染「现在」游标，不固定时钟会导致 routine/rplans 随分钟漂移）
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
const STUB_ANCHOR='<script>try{document.documentElement.setAttribute';
if(s.indexOf(STUB_ANCHOR)>=0)s=s.replace(STUB_ANCHOR,STUB+STUB_ANCHOR);

const probe=fs.readFileSync(path.join(__dirname,'v72_probe.js'),'utf8');
if(s.indexOf('</body>')<0)throw new Error('</body> anchor not found');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;var ONLY='+JSON.stringify(ONLY)+';',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v72probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      var S=window.__v72probe.sections;',
  '      Object.keys(S).forEach(function(k){',
  '        if(ONLY&&ONLY!==k)return;',
  '        try{out[k]=S[k]()}catch(e){out[k]=[{ok:false,name:"SECTION 异常: "+e.message,extra:(e.stack||"").split("\\n").slice(0,5)}]}',
  '      });',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },700);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v72_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900',
  '--virtual-time-budget=60000','--dump-dom','file:///'+file.replace(/\\/g,'/')],
  {stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');p.stdout.on('data',function(d){dom+=d});
p.stderr.setEncoding('utf8');p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},420000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''));process.exit(1)});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,400));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  if(process.env.RAW)console.log(JSON.stringify(o,null,1));
  report(o);
});

function report(o){
  let pass=0,fail=0;
  Object.keys(o).forEach(function(sec){
    console.log('===== '+sec+' =====');
    (o[sec]||[]).forEach(function(r){
      if(r.ok){pass++;console.log('  [PASS] '+r.name)}
      else{
        fail++;
        console.log('  [FAIL] '+r.name+(r.extra!==undefined&&r.extra!==null?(' -> '+JSON.stringify(r.extra)):''));
      }
    });
  });
  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
