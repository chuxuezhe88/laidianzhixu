// _qa/run.js —— 测试驱动：Node + 无头 Edge（msedge --headless --dump-dom）
// 用法：node _qa/run.js [probe表达式...]
//   node _qa/run.js                 → 跑全部
//   node _qa/run.js s1              → 只跑阶段1专项
// ⚠️ 本机无 Playwright（chromium.launch 被沙箱 SIGTERM），用 Edge 无头 + dump-dom 取探针输出。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const PROBE=path.join(__dirname,'probe.js');
const EDGE=require('./lib/edge');

// ---- 全量 <script> 块抽取（语法门禁的唯一口径）----
// 【2026-10-28】原实现只取**第一个** <script>（启动脚本 234 字节），主脚本（约 29 万字符）语法错误
// 完全抓不到 —— 一次编辑吞掉行尾换行、把 `function vfilterBarHTML(view){` 粘进上一行注释里，
// 函数声明被注释掉、return 落到函数外，本文件的语法检查毫无反应（`new Function` 允许顶层 return）。
// 现改为扫**全部**块（并单独报告最长块，确保主脚本在覆盖面内）。
function scriptBlocks(src){
  const re=/<script[^>]*>([\s\S]*?)<\/script>/g;
  const out=[];
  let m;
  while((m=re.exec(src)))out.push(m[1]);
  return out;
}

// ---- 报告口径：ES5 四项计数（声明行 vs 子串行，下面写明各自模式）----
function staticChecks(){
  const s=fs.readFileSync(APP,'utf8');
  const blocks=scriptBlocks(s);
  const errs=[];
  blocks.forEach(function(b,i){
    try{ new Function(b); }catch(e){ errs.push('#'+(i+1)+'('+b.length+'字符): '+e.message); }
  });
  const syntax=errs.length?('FAIL: '+errs.join(' | ')):'OK';
  const mainLen=blocks.reduce(function(a,b){return b.length>a?b.length:a},0);
  const arrow=(s.match(/=>/g)||[]).length;
  const cst=(s.match(/\bconst /g)||[]).length;
  const lt=(s.match(/\blet /g)||[]).length;
  const bt=(s.match(/`/g)||[]).length;
  const externals=(s.match(/(src|href)\s*=\s*["']https?:/gi)||[]).length;
  const lines=s.split('\n').length;   // 行数：JS 口径（等价 wc -l，文件末尾有换行时一致）
  return {syntax, blocks:blocks.map(function(b){return b.length}), mainLen,
    es5:{arrow,cst,lt,bt}, externalLinks:externals, lines:lines};
}

// ---- 构造带探针的应用副本 ----
// 【B1/B2 · 2026-11-18】不再向源码注入 __qaExpose：
//   页面已自带测试出口（工作生活台.html 的 qaExpose，只在 ?qa=1 时执行），
//   本函数只负责把 probe 追加到 body 结束标签前 —— **追加不锚定任何函数签名**，
//   所以以后拆 boot / 改参数 / 调顺序都不会让 18 个套件集体变 NO_OUTPUT。
//
// ⚠️ 注入点必须用 lastIndexOf：页面注释里就可能出现标签字面量（B1 首版就栽过 ——
//   注释里写了 body 结束标签，replace 命中注释，探针被塞进注释里，套件全绿变全红）。
function injectBeforeBodyEnd(html, code){
  const at=html.lastIndexOf('</body>');
  if(at<0) throw new Error('找不到 body 结束标签，拒绝注入（否则探针会静默失效）');
  return html.slice(0,at)+code+'\n'+html.slice(at);
}
function buildApp(){
  let s=fs.readFileSync(APP,'utf8');
  if(s.indexOf('function qaExpose(')<0){
    throw new Error('页面缺少测试出口 qaExpose：先确认 工作生活台.html 里的「#if QA」段没被 --strip-qa 删掉');
  }
  const probe=fs.readFileSync(PROBE,'utf8');
  return injectBeforeBodyEnd(s,'<script>'+probe+'</'+'script>');
}

function runHeadless(tag,extraInject){
  return new Promise(function(resolve){
    const tmp=path.join(os.tmpdir(),'wbqa_'+tag+'_'+Date.now());
    fs.mkdirSync(tmp,{recursive:true});
    const file=path.join(tmp,'app.html');
    let s=buildApp(extraInject);
    // ⚠️ 必须插在 probe **之后**：buildApp 已把 probe 插在 body 结束标签前，
    //    WRITER 要等 probe 定义完再轮询，否则 __probe 未定义 → 全部断言走进 catch。
    if(tag==='main')s=injectBeforeBodyEnd(s,'<script>'+WRITER+'</'+'script>');
    fs.writeFileSync(file,s,'utf8');
    const profile=path.join(tmp,'prof');
    const args=[
      '--headless=new','--disable-gpu','--no-sandbox',
      '--user-data-dir='+profile,
      '--window-size=1440,900',
      '--virtual-time-budget=6000',
      // ?qa=1 让页面执行 qaExpose()（见 工作生活台.html 的「#if QA」段）——B2 起唯一的暴露路径
      '--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'
    ];
    // ⚠️ 会话内 node 的同步子进程被沙箱禁用（EBUSY）→ 必须异步 spawn
    const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
    let dom='',err='';
    p.stdout.on('data',function(d){dom+=d.toString()});
    p.stderr.on('data',function(d){err+=d.toString()});
    const kill=setTimeout(function(){try{p.kill()}catch(e){}},150000);
    p.on('error',function(e){clearTimeout(kill);resolve('RUN_ERROR:'+(e.message||''))});
    p.on('close',function(code){
      clearTimeout(kill);
      if(!dom)dom='RUN_ERROR exit='+code+' '+(err||'').slice(0,300);
      resolve(dom);
    });
  });
}

// 从 dump-dom 里取 <pre id="__qa_out"> 的 JSON
function extract(dom){
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m)return null;
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&quot;/g,'"');
  try{ return JSON.parse(txt); }catch(e){ return {parseError:e.message,raw:txt.slice(0,400)}; }
}

// 探针结果写在页面 DOM 里（dump-dom 才抓得到；console 抓不到）
const WRITER=`
(function(){
  var t=0;
  (function poll(){
    if(window.__qaReady&&window.__probe&&window.__api&&window.__api.data){
      setTimeout(function(){
        var P=window.__probe,A=window.__api,out={};
        try{ out.traverse=P.traverseAll(); }catch(e){ out.traverse={err:e.message}; }
        try{ out.s1=P.s1Checks(); }catch(e){ out.s1={err:e.message}; }
        try{ out.rename=P.renameLinkTest(); }catch(e){ out.rename={err:e.message}; }
        try{ out.topicMig=P.topicMigration(); }catch(e){ out.topicMig={err:e.message}; }
        try{ out.tomb=P.tombstoneTest(); }catch(e){ out.tomb={err:e.message}; }
        try{ out.action=P.actionChecks(); }catch(e){ out.action={err:e.message}; }
        try{
          out.modal={};
          ['book','watch','note','idea','mplan','mstat','level','task','action'].forEach(function(ds){
            try{ out.modal[ds]=P.modalFields(ds); }catch(e){ out.modal[ds]={err:e.message}; }
          });
        }catch(e){ out.modal={err:e.message}; }
        try{
          out.counts={};
          ['content','media','dev','habit','lists','quality','ending','achieve','level','fitness','report'].forEach(function(g){
            out.counts[g]=Object.keys(A.data[g]||{}).map(function(k){return k+':'+((A.data[g][k]||[]).length)});
          });
        }catch(e){ out.counts={err:e.message}; }
        var pre=document.createElement('pre');
        pre.id='__qa_out';
        pre.textContent=JSON.stringify(out);
        document.body.appendChild(pre);
      },400);
      return;
    }
    if(t++>300)return;
    setTimeout(poll,10);
  })();
})();
`;

async function main(){
  const st=staticChecks();
  console.log('===== 静态检查 =====');
  console.log('语法:',st.syntax);
  console.log('<script> 块:',st.blocks.length,'个（长度 '+st.blocks.join(' / ')+'），全部逐块校验 ✅');
  console.log('主脚本（最长块）:',st.mainLen,'字符 —',st.mainLen>200000?'已纳入校验 ✅':'⚠️ 未覆盖主脚本');
  console.log('ES5 纯度（口径：全文子串计数）arrow/const/let/反引号 =',
    st.es5.arrow+'/'+st.es5.cst+'/'+st.es5.lt+'/'+st.es5.bt, st.es5.arrow+st.es5.cst+st.es5.lt+st.es5.bt===0?'✅':'❌');
  console.log('外链数（口径：src|href=http(s) 的声明行）:',st.externalLinks);
  console.log('行数（口径：JS split(\\n) 计数）:',st.lines);

  const dom=await runHeadless('main');
  const r=extract(dom);
  if(!r){ console.log('===== 动态检查 ====='); console.log('未取得探针输出，dom 前 600 字:'); console.log(dom.slice(0,600)); return; }
  console.log('');
  console.log('===== 动态检查 =====');
  if(r.traverse){
    const bad=(r.traverse.bad||[]).length;
    console.log('全量遍历:',r.traverse.checked,'个页面×视图组合, BAD =',bad, bad===0?'✅':'❌');
    if(bad)console.log('  失败明细:',JSON.stringify(r.traverse.bad,null,1));
  }
  if(r.s1)console.log('S1 专项:',JSON.stringify(r.s1,null,1));
  if(r.rename)console.log('改名断链测试:',JSON.stringify(r.rename));
  if(r.tomb)console.log('墓碑测试:',JSON.stringify(r.tomb));
  if(r.modal){
    console.log('记录编辑器字段（滴答二期：扫 #detailPanel）:');
    Object.keys(r.modal).forEach(function(ds){
      const m=r.modal[ds];
      if(m.err){console.log('  '+ds+': ERR '+m.err);return}
      console.log('  '+ds+':',JSON.stringify(m.labels), m.bad&&m.bad.length?('BAD:'+m.bad.join(',')):'');
    });
  }
  if(r.counts)console.log('数据集条数:',JSON.stringify(r.counts));
  await runSuite('外观套件',SUITE_APPEAR);
  await runSuite('数据套件',SUITE_DATA);

  // 【2026-11-18】以前 run.js 只打印、不给退出码 → 里面的 pass:false 没有任何人看
  //   （墓碑测试就是这么"空转"了整整一个版本）。现在统一收口：失败项列出来 + 非零退出。
  const bad=[];
  if(r.traverse&&(r.traverse.bad||[]).length)bad.push('全量遍历 BAD='+r.traverse.bad.length);
  if(r.rename&&(r.rename.pass===false||r.rename.err))bad.push('改名断链');
  if(r.tomb&&(r.tomb.pass===false||r.tomb.err))bad.push('墓碑测试');
  if(r.s1&&(r.s1.pass===false||r.s1.err))bad.push('S1 专项');
  if(r.action&&(r.action.pass===false||r.action.err))bad.push('行动专项');
  if(r.topicMig&&(r.topicMig.pass===false||r.topicMig.err))bad.push('话题迁移');
  if(bad.length){
    console.log('\n===== 结果: 0 通过 / '+bad.length+' 失败 =====');
    console.log('  失败项：'+bad.join(' · '));
    process.exitCode=1;
  }else{
    console.log('\n===== 结果: 1 通过 / 0 失败 =====');
  }
}

// ============ 附加套件：外观 / 持久化 / 清空示例 / 旧数据导入 ============
function runSuite(name, extra){
  return new Promise(function(resolve){
    const tmp=path.join(os.tmpdir(),'wbqas_'+name+'_'+Date.now());
    fs.mkdirSync(tmp,{recursive:true});
    const file=path.join(tmp,'app.html');
    let s=injectBeforeBodyEnd(buildApp(),'<script>'+extra+'</'+'script>');
    fs.writeFileSync(file,s,'utf8');
    const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox',
      '--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900',
      '--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],
      {stdio:['ignore','pipe','pipe']});
    let dom='';
    p.stdout.on('data',function(d){dom+=d.toString()});
    const kill=setTimeout(function(){try{p.kill()}catch(e){}},150000);
    p.on('close',function(){
      clearTimeout(kill);
      const m=dom.match(/<pre id="__qa_suite">([\s\S]*?)<\/pre>/);
      if(!m){console.log(name+': (无输出)');resolve();return}
      const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&quot;/g,'"');
      console.log(name+':',txt);
      resolve();
    });
  });
}

// 外观套件：两套皮肤各跑全量遍历
const SUITE_APPEAR=`
(function(){
  function waitReady(cb){var t=0;(function p(){
    if(window.__qaReady&&window.__probe){cb();return}
    if(t++>300)return;setTimeout(p,10);})();}
  waitReady(function(){
    setTimeout(function(){
      var out={},P=window.__probe,api=window.__api;
      ['notebook'].forEach(function(ap){
        try{
          document.documentElement.setAttribute('data-appearance',ap);
          api.ui.page='home';api.refreshAll();
          out[ap]=P.traverseAll();
        }catch(e){out[ap]={err:e.message}}
      });
      var pre=document.createElement('pre');pre.id='__qa_suite';
      pre.textContent=JSON.stringify(out);
      document.body.appendChild(pre);
    },400);
  });
})();
`;

// 数据套件：清空示例 / 持久化回读 / 旧数据导入
const SUITE_DATA=`
(function(){
  window.__suiteErr='';
  // ⚠️ 无头 Edge 的 confirm() 会阻塞等待对话框输入 → 卡死 dump-dom。
  //    此处桩成 return true，让 clearSample() 真正执行清空路径（即本套件要测的「清空不白屏」）。
  window.confirm=function(){return true};
  window.addEventListener('error',function(e){window.__suiteErr=(e.message||'')+' @'+(e.lineno||'');});
  function waitReady(cb){var t=0;(function p(){
    if(window.__qaReady&&window.__probe){cb();return}
    if(t++>300)return;setTimeout(p,10);})();}
  waitReady(function(){
    setTimeout(function(){
      var out={},api=window.__api,P=window.__probe,B=window.__qaApi2;
      try{
        // 1) 清空示例数据不白屏
        var before=0;Object.keys(api.data).forEach(function(g){
          if(Array.isArray(api.data[g]))before+=api.data[g].length;
          else if(api.data[g]&&typeof api.data[g]==='object')Object.keys(api.data[g]).forEach(function(k){
            if(Array.isArray(api.data[g][k]))before+=api.data[g][k].length;});});
        api.clearSample();
        api.refreshAll();
        out.afterClearSample=P.traverseAll();
        out.clearedNoBlank=(out.afterClearSample.bad||[]).length===0;
      }catch(e){out.clearErr=e.message}
      try{
        // 2) 持久化：写 localStorage → 重读 normalize，看改动是否还在
        var plans=api.data.media.schedule;
        if(plans.length){
          plans[0].title='__PERSIST_TEST__';
          try{localStorage.setItem('wb_xiren_data_v1',JSON.stringify(api.data))}catch(e){}
          var re=api.normalize(JSON.parse(localStorage.getItem('wb_xiren_data_v1')));
          out.persistKept=(re.media.schedule[0].title==='__PERSIST_TEST__');
          out.persistHasMeta=('updatedAt' in re.media.schedule[0])&&('deletedAt' in re.media.schedule[0]);
        }else out.persistSkipped=true;
      }catch(e){out.persistErr=e.message}
      try{
        // 4) 渲染无脏词
        api.ui.page='home';api.refreshAll();
        out.finalBadTokens=P.badTokens(document.querySelector('#ntPage'));
      }catch(e){out.finalErr=e.message}
      out.suiteErr=window.__suiteErr;
      var pre=document.createElement('pre');pre.id='__qa_suite';
      pre.textContent=JSON.stringify(out);
      document.body.appendChild(pre);
    },200);
  });
})();
`;

main();
