// _qa/port13.js —— 【第八批·第七回】报表自动创建 无头回归 runner（每日日报 / 月末建下月月报）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..','..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,setPage:setPage,todayStr:todayStr,tomb:tomb,isGone:isGone,',
  '    recTitle:recTitle};',
  '  window.__qaFc13={ensureDailyReport:ensureDailyReport,ensureMonthReport:ensureMonthReport,',
  '    ensureAutoReports:ensureAutoReports,nextMonthStr:nextMonthStr};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
const bootAnchor='  tryReconnect();\n}';
if(s.indexOf(bootAnchor)<0)throw new Error('boot anchor not found');
s=s.replace(bootAnchor,'  tryReconnect();\n  __qaExpose();\n}');
s=s.replace('function boot(){',api+'\nfunction boot(){');

const probe=fs.readFileSync(path.join(__dirname,'b13_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port13probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.boot=safe(function(){return window.__port13probe.bootChecks()});',
  '      out.month=safe(function(){return window.__port13probe.monthEndChecks()});',
  '      out.mstart=safe(function(){return window.__port13probe.monthStartChecks()});',
  '      out.tomb=safe(function(){return window.__port13probe.tombstoneChecks()});',
  '      out.clean=safe(function(){return window.__port13probe.cleanup()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port13_'+Date.now());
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
  ['boot','month','mstart','tomb','clean'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① boot 自动建：今天的日报必存在');
  const b=o.boot||{};
  ok('今天的日报恰 1 条',b.todayCount===1,b.todayCount);
  ok('记录内容完整（date/id/updatedAt，summary 空）',
     !!b.rec&&b.rec.summary===''&&b.rec.id===true&&b.rec.updatedAt===true&&b.rec.deletedAt==='',b.rec);
  ok('日报页面上可见今天的日期',b.pageHasToday===true,b.todayDate);
  ok('页面无脏标记',(b.pageBad||[]).length===0,b.pageBad);

  sec('② 月末建下月月报：10/31 → 2026-11 + 幂等 + 非月末不动 + 跨年');
  const m=o.month||{};
  ok('调用前 2026-11 月报不存在',m.before11===0,m.before11);
  ok('10/31 调用 → 建出（返回 true）',m.built1===true,m.built1);
  ok('2026-11 月报恰 1 条',m.after11===1,m.after11);
  ok('标题 =「2026-11 月度复盘」',m.titleOk===true,m.janTitle);
  ok('month 字段 = 2026-11 且 summary 空',m.monthOk===true&&m.summaryEmpty===true);
  ok('元数据齐全（id/updatedAt）',m.hasMeta===true);
  ok('幂等：再调返回 false、不重复建',m.built2===false&&m.afterAgain===1,{r:m.built2,n:m.afterAgain});
  ok('非月末（10/15）不动作',m.builtNonEnd===false,m.builtNonEnd);
  ok('跨年：12/31 → 2027-01 建出',m.builtXmas===true&&m.janExists===1,{r:m.builtXmas,n:m.janExists});
  ok('跨年标题 =「2027-01 月度复盘」',/^2027-01/.test(m.janTitle||''),m.janTitle);

  sec('③ 月初兜底：前三天（1/2/3）补建本月；第 4 天起不补；月末正向仍工作');
  const ms=o.mstart||{};
  ok('调用前 2027-05 月报不存在',ms.before5===0,ms.before5);
  ok('05-01 调用 → 补建出（返回 true）',ms.built051===true,ms.built051);
  ok('2027-05 月报恰 1 条',ms.after051===1,ms.after051);
  ok('补建标题 =「2027-05 月度复盘」',/^2027-05/.test(ms.title051||''),ms.title051);
  ok('幂等：05-02 / 05-03 再调均 false 且不重复',ms.built052===false&&ms.built053===false&&ms.count5===1,{r2:ms.built052,r3:ms.built053,n:ms.count5});
  ok('第 4 天起不补：06-04 不动作、2027-06 不出现',ms.built064===false&&ms.noJune===0,{r:ms.built064,n:ms.noJune});
  ok('月中（06-15）不补、2027-06 仍不出现',ms.builtMid===false&&ms.noJune2===0,{r:ms.builtMid,n:ms.noJune2});
  ok('月末正向仍工作：06-30 → 建出 2027-07',ms.built0630===true&&ms.july===1,{r:ms.built0630,n:ms.july});

  sec('④ 墓碑尊重：删掉今天的日报 → 不重建');
  const t=o.tomb||{};
  ok('探针找到今天的日报',t.found===true);
  ok('标记删除成功',t.deleted===true);
  ok('再调 ensureDailyReport → 返回 false（不重建）',t.notRebuilt===true,t.notRebuilt);
  ok('仍只有那条墓碑、无新 live 记录',t.stillGone===true);
  ok('探针恢复墓碑（卫生）',t.restored===true);

  sec('⑤ 清理');
  const c=o.clean||{};
  ok('2026-11 探针月报已移除',c.m11Left===0,c.m11Left);
  ok('2027-01 探针月报已移除',c.janLeft===0,c.janLeft);
  ok('2027-05 / 2027-07 探针月报已移除',c.m05Left===0&&c.julLeft===0,{a:c.m05Left,b:c.julLeft});
  ok('今日日报保留（不被误删）',c.todayDailyLeft===1,c.todayDailyLeft);
  ok('首页无脏标记',(c.pageBad||[]).length===0,c.pageBad);

  console.log('');
  console.log('===== 报表自动创建结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
