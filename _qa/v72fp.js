// _qa/v72fp.js —— 【v72·阶段 0/4】51 视图 auto 路径指纹 runner
// 用法：
//   node _qa/v72fp.js                  → 打印 51 条指纹 + 汇总（阶段 0 取基线）
//   node _qa/v72fp.js --save BASE.json → 另存基线
//   node _qa/v72fp.js --cmp BASE.json  → 与基线逐条对比（阶段 4 最关键的一条验收）
//   QA_APP=副本.html                   → 指向变异/阶段副本（不动主文件）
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,viewBodyHTML:viewBodyHTML,',
  '    toolbarHTML:toolbarHTML,rowsOf:rowsOf,curView:curView,pageOf:pageOf};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
// 【阶段 0 实测事故·两次】首次取基线时 media/* 四个视图每次「同长度不同 sha1」；一次通过后又发现
//   routine/rplans 会随**当前分钟**变化。两处根因都是「渲染输出里带了运行期易变值」：
//   ① `uid()=DEV_PREFIX+'-'+Date.now().toString(36)+Math.random()...` → media 种子记录的 id；
//   ② `routineNowHM()` 读当前时刻 → 作息时间轴上的「现在」游标。
//   → 指纹必须在**确定环境**下取，否则「逐字节一致」这条验收永远红（而且会间歇性地红，最难查）。
//   办法：在**主脚本之前**注入确定性桩：Math.random 走固定 LCG；Date.now 与**无参 new Date()**
//   都固定到一个时刻。其余 Date 用法（new Date(y,m,1) / Date.parse / 带参构造）原样转发，
//   因为日历的「当月天数 / 星期几」必须按真实日期算，不能被桩吃掉。
const FIXED_MS=1767232800000;   // 2026-01-01 10:00（UTC+8），本地时间看起来正常
const STUB='<script>(function(){'+
  'var Real=Date,FIXED='+FIXED_MS+';'+
  'function Fake(){'+
  '  if(!(this instanceof Fake))return Real.apply(null,arguments);'+      // Date() 当函数调用 → 字符串
  '  if(arguments.length===0)return new Real(FIXED);'+                     // new Date() → 固定时刻
  '  return new (Function.prototype.bind.apply(Real,[null].concat(Array.prototype.slice.call(arguments))))();'+
  '}'+
  'Fake.now=function(){return FIXED};'+
  'Fake.parse=Real.parse;Fake.UTC=Real.UTC;Fake.prototype=Real.prototype;'+
  'var seed=20260101;Math.random=function(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};'+
  'window.Date=Fake;'+
  '})();<'+'/script>';
// 【v85】首帧脚本开头改成读颜色偏好（不再是 setAttribute 打头），锚点跟着换到稳定前缀 TK。
const STUB_ANCHOR='<script>try{var TK=';
if(s.indexOf(STUB_ANCHOR)<0)throw new Error('stub anchor not found');
s=s.replace(STUB_ANCHOR,STUB+STUB_ANCHOR);
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'v72fp_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v72fp&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out;',
  '      try{out=window.__v72fp.fingerprints()}catch(e){out={err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v72fp_'+Date.now());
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
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,800));process.exit(1)}
  report(o);
});

function report(o){
  if(o.err){console.log('PROBE_ERR '+o.err+'\n'+JSON.stringify(o.stack));process.exit(1)}
  const keys=Object.keys(o.fp||{}).sort();
  console.log('===== 51 视图 viewBodyHTML 指纹（auto 路径）=====');
  console.log('视图数: '+o.views+'　合计字符数: '+o.totalLen);
  keys.forEach(function(k){
    const f=o.fp[k];
    console.log('  '+k+'  '+f.sha1+'  '+f.len);
  });
  if((o.bad||[]).length){
    console.log('\n❌ 渲染异常 '+o.bad.length+' 条:');
    o.bad.forEach(function(b){console.log('  '+b.key+' -> '+b.err)});
  }else console.log('\n✅ 0 条渲染异常');

  const av=process.argv.indexOf('--save');
  if(av>0&&process.argv[av+1]){
    const target=path.resolve(process.argv[av+1]);
    fs.writeFileSync(target,JSON.stringify({views:o.views,totalLen:o.totalLen,fp:o.fp},null,1),'utf8');
    console.log('基线已写入 '+target);
  }
  const cv=process.argv.indexOf('--cmp');
  if(cv>0&&process.argv[cv+1]){
    const base=JSON.parse(fs.readFileSync(path.resolve(process.argv[cv+1]),'utf8'));
    const bk=Object.keys(base.fp||{}),now=o.fp||{};
    // 【2026-11-04·基线口径收紧】基线文件可以声明两类**有界的**预期差异，除此之外一律判红：
    //   · knownDiffs[key] = {lenDeltaMax, reason}  → 只有「长度变化 ≤ lenDeltaMax」才算已知差异
    //     （指纹是 sha1，无法逐字归一；用**长度上界**把这个口子压到最小：
    //       report/daily 要求长度完全相同（0），settings/set 只允许 ±2 字符的记录数增长）
    //   · expectedExtra[key] = 理由             → 只放过**点名列出**的新视图（v73 的 4 个 billing 视图）
    //   --strict 时已知差异也判红（用于「我只想看有没有任何变化」的场合）。
    const known=(base.knownDiffs||{}),expExtra=(base.expectedExtra||{});
    const STRICT=process.argv.indexOf('--strict')>0;
    const miss=[],diff=[],knownDiff=[],extra=[],extraKnown=[];
    bk.forEach(function(k){
      if(!now[k]){miss.push(k);return}
      const changed=(now[k].sha1!==base.fp[k].sha1||now[k].len!==base.fp[k].len);
      if(!changed)return;
      const rule=known[k];
      const lenOk=rule&&Math.abs(now[k].len-base.fp[k].len)<=(rule.lenDeltaMax||0);
      if(rule&&lenOk&&!STRICT)knownDiff.push({key:k,base:base.fp[k],now:now[k],reason:rule.reason});
      else diff.push({key:k,base:base.fp[k],now:now[k],rule:rule||null});
    });
    Object.keys(now).forEach(function(k){
      if(base.fp[k])return;
      if(expExtra[k]&&!STRICT)extraKnown.push(k); else extra.push(k);
    });
    console.log('\n===== auto 等价对比（vs '+process.argv[cv+1]+'）=====');
    if(base.note)console.log('  基线说明: '+String(base.note).slice(0,160)+'…');
    console.log('  基线视图数 '+bk.length+' / 当前 '+Object.keys(now).length);
    console.log('  缺失: '+miss.length+(miss.length?(' -> '+miss.join(', ')):''));
    console.log('  多出: '+extra.length+(extra.length?(' -> '+extra.join(', ')):'')
      +(extraKnown.length?('　[预期内] '+extraKnown.join(', ')):''));
    console.log('  逐字节不一致: 真实 '+diff.length+' / 已知 '+knownDiff.length);
    knownDiff.forEach(function(d){
      console.log('   [KNOWN] '+d.key+'  base('+d.base.len+') now('+d.now.len+')  '+(d.reason||'').slice(0,90)+'…');
    });
    diff.forEach(function(d){
      console.log('   [DIFF] '+d.key+'  base '+d.base.sha1+'('+d.base.len+')  now '+d.now.sha1+'('+d.now.len+')'
        +(d.rule?(STRICT?'  ← --strict 模式：已知差异也判红（长度仍在 lenDeltaMax='+d.rule.lenDeltaMax+' 内）':'  ← 超出已知差异上界 lenDeltaMax='+d.rule.lenDeltaMax):''));
    });
    const okAll=(miss.length===0&&extra.length===0&&diff.length===0);
    console.log('  '+(okAll
      ? ('✅ PASS：无缺失 / 多出的 '+extraKnown.length+' 条均在 expectedExtra 内 / 真实差异 0（已知 '+knownDiff.length+' 条在长度上界内）')
      : '❌ FAIL：auto 路径被改动'));
    if(!okAll)process.exitCode=1;
  }
  if((o.bad||[]).length)process.exitCode=1;
  process.exit(process.exitCode||0);
}
