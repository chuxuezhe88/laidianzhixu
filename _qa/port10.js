// _qa/port10.js —— 外观两态（默认=流光玻璃）/ 删除热量目标 / 任务看板与时间线无头功能回归 runner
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
  '    dsList:dsList,openRecord:openRecord,setPage:setPage,closeModal:closeModal,recTitle:recTitle};',
  '  window.__qaApi2={};   // 【v84】getAppearance 已删：皮肤恒 liquid，改由 attribute 直读',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port10_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port10probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.appear=safe(function(){return window.__port10probe.appearChecks()});',
  '      out.diet=safe(function(){return window.__port10probe.dietGoneChecks()});',
  '      out.board=safe(function(){return window.__port10probe.boardChecks()});',
  '      out.tl=safe(function(){return window.__port10probe.timelineChecks()});',
  '      out.sweep=safe(function(){return window.__port10probe.sweepChecks()});',
  '      out.geom=safe(function(){return window.__port10probe.tableGeomChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port10_'+Date.now());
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
  ['appear','diet','board','tl','sweep','geom'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 外观：固定 Notion 笔记（颜色三态见 port28）');
  const ap=o.appear||{};
  // 首帧防闪烁脚本的端到端验证：全新 profile（无颜色偏好）加载后外观属性必须已是 liquid
  ok('首帧外观属性 = notebook',ap.firstFrameAttr==='notebook',ap.firstFrameAttr);
  ok('偏好页只有 1 张外观卡',ap.cardCount===1,ap.cardCount);
  ok('卡片是只读展示块（不是按钮，点了也没反应）',ap.buttonCount===0,ap.buttonCount);
  ok('恰 1 张卡处于选中态',ap.highlighted===1,ap.highlighted);
  ok('卡片写的是 Notion 笔记',ap.hasNotebook===true,ap.hasNotebook);
  ok('流光玻璃卡不再出现',ap.hasLiquidCard===false,ap.hasLiquidCard);
  ok('文案说明固定 Notion 笔记模式',ap.hintOnly===true);
  ok('残留 liquid 偏好不再改皮肤（恒 notebook）',ap.getStaleLiquid==='notebook',ap.getStaleLiquid);
  ok('非法值不改皮肤（恒 notebook）',ap.getIllegal==='notebook',ap.getIllegal);
  ok('未设置时皮肤仍是 notebook',ap.getUnset==='notebook',ap.getUnset);
  ok('渲染后 html 外观属性仍是 notebook',ap.attrNow==='notebook',ap.attrNow);
  ok('偏好页无脏标记',(ap.bad||[]).length===0,ap.bad);

  sec('② 删除热量目标（设置页无痕）');
  const dg=o.diet||{};
  ok('设置页无「目标热量」字样',dg.noTargetText===true);
  ok('无 setTarget 输入框',dg.noSetTarget===true);
  ok('无「保存目标」按钮',dg.noSaveBtn===true);
  ok('[反向] 名称输入仍在',dg.nameInputStill===true);
  ok('[反向] 清空示例入口仍在',dg.clearsampleStill===true);
  ok('设置页无脏标记',(dg.bad||[]).length===0,dg.bad);

  sec('③ 任务看板：三列 + 推进链 + 卡片开面板');
  const bd=o.board||{};
  ok('种子任务存在',bd.tkFound===true);
  ok('看板三列',bd.colCount===3,bd.colCount);
  ok('列头 = 状态三项',(bd.colHeads||[]).length===3,bd.colHeads);
  ok('首列即「待开始」',String((bd.colHeads||[])[0]||'').indexOf('待开始')>=0,bd.colHeads);
  ok('卡片已渲染',bd.cardFound===true);
  ok('卡片在「待开始」列',bd.cardInFirstCol===true);
  ok('推进按钮存在且文案 = 推进到进行中',bd.advFound===true&&String(bd.advText||'').indexOf('推进到进行中')>=0,bd.advText);
  ok('点推进 → 状态 = 进行中',bd.afterAdv==='进行中',bd.afterAdv);
  ok('按钮更新为「推进到已完成」',String(bd.adv2Text||'').indexOf('推进到已完成')>=0,bd.adv2Text);
  ok('再推进 → 状态 = 已完成',bd.afterAdv2==='已完成',bd.afterAdv2);
  ok('链末端无推进按钮',bd.noMoreBtn===true);
  ok('点卡片 → 详情面板打开',bd.panelOpened===true);
  ok('看板无脏标记',(bd.bad||[]).length===0,bd.bad);

  sec('④ 任务时间线：due 升序 / 空最后 / 逾期着色');
  const tl=o.tl||{};
  ok('三条探针任务均渲染',JSON.stringify(tl.found)==='[true,true,true]',tl.found);
  ok('排序：早 → 晚 → 无日期（空最后）',tl.orderOk===true,tl.idx);
  ok('逾期行日期红着色（.gt.red）',tl.overdueRed===true);
  ok('逾期行含「逾期 N 天」提示',tl.overdueHint===true);
  ok('无日期行显示 — 占位',tl.emptyDateDash===true);
  ok('状态 pill 渲染',tl.hasStatusPill===true);
  ok('行点击 → 详情面板打开',tl.panelOpened===true);
  ok('时间线无脏标记',(tl.bad||[]).length===0,tl.bad);
  ok('探针任务已清理',tl.cleaned===true);

  sec('⑤ 视图遍历与标签');
  const sw=o.sweep||{};
  ok('task 页 5 个标签（v85 五标准形态）',sw.vtabCount===5,sw.vtabCount);
  ok('五标签 = 任务/看板/时间线/日历/画廊',
     JSON.stringify(sw.vtabLabels)===JSON.stringify(['任务','看板','时间线','日历','画廊']),sw.vtabLabels);
  ok('遍历无脏标记',(sw.bad||[]).length===0,sw.bad);

  sec('⑥ 表格几何：单元格横向对齐（防 .row 撞车回归）');
  const gm=o.geom||{};
  (gm.list||[]).forEach(function(x){
    if(x.miss||x.err){ok('['+x.at+'] 表格与数据行存在',false,x);return}
    ok('['+x.at+'] tr 保持 table-row',x.trDisplay==='table-row',x.trDisplay);
    ok('['+x.at+'] td 保持 table-cell',x.tdDisplay==='table-cell',x.tdDisplay);
    ok('['+x.at+'] 同行前两格 y 相同（横向对齐）',x.sameY===true,x);
    ok('['+x.at+'] 前两格 x 递增（从左到右）',x.xAsc===true,x);
    ok('['+x.at+'] 表格带滚动容器且 overflow=auto',x.wrap===true&&x.wrapOverflow==='auto',{w:x.wrap,o:x.wrapOverflow});
  });
  ok('几何抽查无脏标记',(gm.bad||[]).length===0,gm.bad);

  console.log('');
  console.log('===== 外观/热量/看板时间线结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
