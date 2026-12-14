// _qa/port9.js —— 阶段2「云同步」无头功能回归 runner
// 模式①：本地 http 服务 + Mock SDK + 注入测试 publicConfig（主测：合并/推拉/冲突/降级/白名单）
// 模式②：file:// + 已配置（门控：同步入口关闭并说明）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const http=require('http');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const MOCK=[
'<scr'+'ipt>',
'window.__mockCloud={row:null,session:null,authCalls:[]};',
'(function(){',
'  function execSelect(){var M=window.__mockCloud;return Promise.resolve({data:M.row?{doc:M.row.doc,rev:M.row.rev}:null,error:null});}',
'  function execInsert(rec){var M=window.__mockCloud;if(M.row)return Promise.resolve({data:null,error:{code:"23505"}});M.row={doc:rec.doc,rev:rec.rev};return Promise.resolve({data:[{doc:M.row.doc,rev:M.row.rev}],error:null});}',
'  function execUpdate(st){var M=window.__mockCloud;if(!M.row)return Promise.resolve({data:[],error:null});if(st.eq&&st.eq.rev!==M.row.rev)return Promise.resolve({data:[],error:null});M.row.doc=st.patch.doc;M.row.rev=st.patch.rev;return Promise.resolve({data:[{doc:M.row.doc,rev:M.row.rev}],error:null});}',
'  function from(table){',
'    var st={op:"select",eq:null,patch:null,rec:null};',
'    var api={};',
'    api.select=function(){',
'      if(st.op==="select")return {maybeSingle:function(){return execSelect()}};',
'      if(st.op==="insert")return execInsert(st.rec);',
'      return execUpdate(st);',
'    };',
'    api.insert=function(rec){st.op="insert";st.rec=rec;return api};',
'    api.update=function(patch){st.op="update";st.patch=patch;return api};',
'    api.eq=function(c,v){st.eq=st.eq||{};st.eq[c]=v;return api};',
'    return api;',
'  }',
'  window.WorkBuddyCloud={createWorkBuddyCloud:function(opts){',
'    window.__mockOpts=opts;',
'    return {',
'      database:{from:from},',
'      auth:{',
'        getSession:function(){return Promise.resolve({data:window.__mockCloud.session,error:null})},',
'        sendOtp:function(o){window.__mockCloud.authCalls.push(["sendOtp",o]);return Promise.resolve({data:{verificationId:"v1",isExistingUser:true},error:null})},',
'        verifyOtp:function(o){window.__mockCloud.authCalls.push(["verifyOtp",o]);window.__mockCloud.session={user:{phone:o.phone}};return Promise.resolve({data:{user:{phone:o.phone}},error:null})},',
'        signOut:function(){window.__mockCloud.authCalls.push(["signOut"]);window.__mockCloud.session=null;return Promise.resolve({data:null,error:null})}',
'      }',
'    };',
'  }};',
'})();',
'</scr'+'ipt>'
].join('\n');

const API_EXPOSE=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    quickAddCommit:quickAddCommit,recTitle:recTitle,',
  '    sync:{online:syncOnline,configured:syncConfigured,usable:syncUsable,ensureCloud:ensureCloud,',
  '      cfg:CLOUD_CFG,state:syncState,meta:syncMeta,saveMeta:saveSyncMeta,markDirty:syncMarkDirty,',
  '      merge:syncMerge,applyChoices:syncApplyChoices,push:syncPush,pull:syncPullMerge,',
  '      sendCode:syncSendCode,verify:syncVerify,signOut:syncSignOut,isPristine:syncIsPristine,',
  '      dataGet:syncDataGet,setData:syncDataSet,recordCreatable:recordCreatable,fieldWritable:fieldWritable,',
  '      statusText:syncStatusText,sdkTimeout:function(){return CLOUD_SDK_TIMEOUT}}',
  '  };',
  '  window.__qaReady=true;',
  '}'
].join('\n');

function buildHtml(withMock){
  let s=fs.readFileSync(APP,'utf8');
  // ① 注入测试 publicConfig（四字段）——【2026-10-13 起】云服务已开通、主文件带真值，
  //    故用正则匹配任意取值（空值/真值皆可），统一替换为测试值再跑；
  //    真值链路由线上域名手测覆盖，确定性测试仍走 mock。
  const cfgRe=/var CLOUD_CFG=\{resourceId:'[^']*',endpoint:'[^']*',oauthRelayBaseUrl:'[^']*',publishableKey:'[^']*'\};/;
  if(!cfgRe.test(s))throw new Error('CLOUD_CFG anchor not found');
  s=s.replace(cfgRe,function(){
    return "var CLOUD_CFG={resourceId:'rid_test',endpoint:'https://test.example',oauthRelayBaseUrl:'https://relay.example',publishableKey:'pk_test'};";
  });
  // ② Mock SDK（仅 http 模式注入；file 模式无关紧要但保持一致）
  if(withMock)s=s.replace('<body>',function(){return '<body>\n'+MOCK});
  // ②b 早期错误捕获（app 脚本 eval 期错误也要能看到，含堆栈）
  s=s.replace('<body>',function(){
    return '<body>\n<scr'+'ipt>window.__errs=[];window.addEventListener("error",function(e){window.__errs.push(String((e.error&&e.error.stack)||e.message||e))});window.addEventListener("unhandledrejection",function(e){window.__errs.push("REJ:"+String((e.reason&&e.reason.stack)||(e.reason&&e.reason.message)||e.reason))});</scr'+'ipt>';
  });
  // ③ api 暴露
  s=s.replace('/* QA-EXPOSE-ANCHOR */',API_EXPOSE+'\n/* QA-EXPOSE-ANCHOR */');
  // ④ 探针
  const probe=fs.readFileSync(path.join(__dirname,'port9_probe.js'),'utf8');
  s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});
  return s;
}

function writer(mode){
  return [
    '(function(){',
    '  var t=0;',
    '  window.addEventListener("error",function(ev){',
    '    try{var pre=document.getElementById("__qa_out");if(!pre){pre=document.createElement("pre");pre.id="__qa_out";document.body.appendChild(pre)}',
    '    pre.textContent=String(pre.textContent==="RUNNING"?"":pre.textContent||"")+" |ERR:"+String((ev.error&&ev.error.stack)||ev.message);}catch(e){}',
    '  });',
    '  (function poll(){',
    '    if(window.__qaReady&&window.__port9probe&&window.__api){run();return}',
    '    if(t++>400){',
    '      var pre=document.createElement("pre");pre.id="__qa_out";',
    '      pre.textContent="POLL_TIMEOUT ready="+!!window.__qaReady+" probe="+!!window.__port9probe+" api="+!!window.__api+" errs="+JSON.stringify(window.__errs||[]);',
    '      document.body.appendChild(pre);',
    '      return;',
    '    }',
    '    setTimeout(poll,20);',
    '  })();',
    '  function run(){',
    '    setTimeout(function(){',
    '      var out={};',
    '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent="RUNNING";',
    '      document.body.appendChild(pre);',
    '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
    '      var p=window.__port9probe;',
    '      var q=Promise.resolve();',
    '      function step(k,fn){q=q.then(function(){pre.textContent="RUNNING:"+k;return Promise.resolve(safe(fn)).then(function(r){out[k]=r},function(e){out[k]={err:String(e&&e.message||e)}})});}',
    '      setTimeout(function(){',
    '        if(pre.textContent.indexOf("RUNNING")===0){pre.textContent=JSON.stringify({stuck:String(pre.textContent),out:out});}',
    '      },22000);',
    mode==='http'
      ? ('      step("cfg",function(){return p.cfgChecks()});'+
         '      step("merge",function(){return p.mergeChecks()});'+
         '      step("flow",function(){return p.pushPullChecks()});'+
         '      step("conflict",function(){return p.conflictFlowChecks()});'+
         '      step("first",function(){return p.firstPullChecks()});'+
         '      step("degrade",function(){return p.degradeChecks()});'+
         '      step("mobile",function(){return p.mobileChecks()});')
      : ('      step("filemode",function(){return p.fileModeChecks()});'),
    '      q.then(function(){pre.textContent=JSON.stringify(out)},function(e){pre.textContent=JSON.stringify({fatal:String(e&&e.message||e),out:out})});',
    '    },600);',
    '  }',
    '})();'
  ].join('\n');
}

function runEdge(target,html){
  return new Promise(function(resolve){
    let s=buildHtml(true);
    s=s.replace('</body>',function(){return '<script>'+writer(target.mode)+'<'+'/script>\n</body>'});
    if(target.mode==='http'){
      // 起本地静态服务
      const srv=http.createServer(function(req,res){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        res.end(s);
      });
      srv.listen(0,'127.0.0.1',function(){
        const port=srv.address().port;
        const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wbqa_port9_'));
        const profile=path.join(tmp,'prof');
        const url='http://127.0.0.1:'+port+'/app.html';
        exec(url,profile,function(dom){
          srv.close();
          resolve(dom);
        });
      });
    }else{
      const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wbqa_port9f_'));
      const f=path.join(tmp,'app.html');
      fs.writeFileSync(f,s,'utf8');
      const profile=path.join(tmp,'prof');
      exec('file:///'+f.replace(/\\/g,'/'),profile,resolve);
    }
  });
}
function exec(url,profile,cb){
  const args=['--headless=new','--disable-gpu','--no-sandbox',
    '--user-data-dir='+profile,
    '--window-size=1440,900','--virtual-time-budget=30000',
    '--dump-dom',url];
  const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
  // ⚠️ 必须按 Buffer 收集再一次解码：逐块 d.toString() 会在多字节汉字被分块截断时插入 U+FFFD，
  //   表现为「本地文件」偶发变成「本地��件」，让中文断言随机红（v107 实测 10 次中 2 次）。
  const domChunks=[],errChunks=[];
  p.stdout.on('data',function(d){domChunks.push(Buffer.from(d))});
  p.stderr.on('data',function(d){errChunks.push(Buffer.from(d))});
  const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
  p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
  p.on('close',function(code){
    clearTimeout(kill);
    if(process.env.QA_KEEP){try{fs.writeFileSync(path.join(ROOT,'_qa','_tmp_dump.html'),dom,'utf8')}catch(e){}}
    const dom=Buffer.concat(domChunks).toString('utf8');
    const err=Buffer.concat(errChunks).toString('utf8');
    const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
    if(!m){console.log('NO_OUTPUT('+url.slice(0,40)+') exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
    const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
    let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
    cb(o);
  });
}

(async function(){
  const httpOut=await runEdge({mode:'http'});
  const fileOut=await runEdge({mode:'file'});
  report(httpOut,fileOut);
})();

function report(o,f){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['cfg','merge','flow','conflict','first','degrade','mobile','filemode'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });
  ok('file 模式段无异常',!(f.filemode&&f.filemode.err),f.filemode&&f.filemode.err);

  sec('① 配置与 SDK 装配（四字段传给 SDK）');
  const cf=o.cfg||{};
  ok('测试配置已注入且整体可用',cf.usable===true&&cf.configured===true&&cf.online===true);
  ok('SDK 装配成功（Mock 客户端就绪）',cf.cloudReady===true);
  ok('endpoint 传入',cf.optsHasEndpoint===true);
  ok('publishableKey 传入',cf.optsHasKey===true);
  ok('oauthRelayBaseUrl 传入',cf.optsHasRelay===true);
  ok('SDK 超时常量存在',typeof cf.sdkTimeout==='number'&&cf.sdkTimeout>0,cf.sdkTimeout);

  sec('② 合并引擎四型（A 并集+墓碑 / B 三选一 / C 不存 / D 覆盖）');
  const m=o.merge||{};
  ok('A 集合并集：两端各加一条 → 两条都在',m.aUnionBoth===true);
  ok('A 集合并集：不弹冲突',m.aUnionNoConflict===true);
  ok('A 同 id 双改：静默新者胜',m.aNewerWins===true);
  ok('A 同 id 双改：仍不弹冲突',m.aNoConflict2===true);
  ok('墓碑粘滞：一端删除优先于另一端后改',m.tombStoneSticky===true);
  ok('墓碑不被复活',m.tombNoResurrect===true);
  ok('B 双改 → 恰 1 处冲突',m.bConflictCount===1,m.bConflictCount);
  ok('冲突定位到 dev/tasks|t1',m.bConflictPath==='dev/tasks'&&m.bConflictId==='t1',{p:m.bConflictPath,i:m.bConflictId});
  ok('B 仅本机改 → 不冲突且取本机',m.bOneSideLocal===true);
  ok('B 仅云端改 → 不冲突且取云端',m.bOneSideRemote===true);
  ok('无共同祖先：B 双改也不弹（静默取新）',m.noBaseSilent===true);
  ok('D 设置：仅本机改 → 保本机',m.dLocalOnly===true);
  ok('D 设置：仅云端改 → 取云端',m.dRemoteOnly===true);
  ok('D 设置：两端都改 → 云端覆盖',m.dBothRemoteWins===true);
  ok('D 覆盖留痕（notes）',m.dNote===true);
  ok('C 派生不落文档',m.cNoDerived===true);
  ok('三选一·用云端 → 内容为云端版',m.choiceRemote===true);
  ok('三选一·用本端 → 内容为本机版',m.choiceLocal===true);
  ok('三选一·两个都留 → 两条记录',m.choiceBothKeep===true);
  ok('「两个都留」副本带（冲突副本）后缀',m.choiceBothTitles===true,m.choiceBothTitles);
  ok('「两个都留」副本是新 id',m.choiceBothNewId===true);

  sec('③ 推拉链路（登录门 / 首推 / CAS / 并发合并 / 墓碑传播）');
  const fl=o.flow||{};
  ok('未登录推送被拦',fl.pushNoLogin===true);
  ok('非法邮箱不发请求',fl.badEmailBlocked===true&&fl.noSendForBadEmail===true);
  ok('正确号码发送成功',fl.sendOk===true);
  ok('邮箱原样传递（不改大小写/不加前缀）',fl.emailPassedRaw===true&&fl.noPhoneKey===true);
  ok('换邮箱后直接验证被拒（须先取码）',fl.wrongEmailRejected===true);
  ok('验证成功建立会话',fl.verifyOk===true&&fl.sessionSet===true);
  ok('verifyOtp 携带 verificationId/isExistingUser/token',fl.verifyPayloadOk===true);
  ok('首推建立云端 rev1',fl.firstPush===true&&fl.cloudRev1===true);
  ok('元数据同步更新（rev=1/base 置位/dirty 清）',fl.metaRev1===true&&fl.metaBaseSet===true&&fl.metaClean===true);
  ok('本地改动标记 dirty',fl.dirtyAfterEdit===true);
  ok('CAS 推送 rev2 成功',fl.casPush===true&&fl.cloudRev2===true);
  ok('笔记进入云端文档（memo 数据集已删，改用 content/notes 承载同一断言）',fl.noteInCloud===true);
  ok('云端并发写 → 推送自动转合并',fl.mergeHappened===true);
  ok('合并结果两端笔记都在',fl.mergedBothNote===true);
  ok('合并后自动回传（rev≥6）',fl.mergedRevAtLeast6===true);
  ok('墓碑传播：被删记录不再出现',fl.tombGone===true);
  ok('墓碑粘滞：拉取后仍是删除态（不复活）',fl.tombStaysGone===true);
  ok('连续拉取 → 已是最新',fl.upToDate===true);

  sec('④ 冲突三选一（UI 全链路 + 撤销）');
  const c9=o.conflict||{};
  ok('双改触发冲突弹窗',c9.conflictModal===true);
  ok('弹窗含 ≥3 个选项（本端/云端/都留）',c9.modalHasRadios===true);
  ok('弹窗含「应用合并」',c9.modalHasApply===true);
  ok('弹窗含「取消（暂不同步）」',c9.modalHasCancel===true);
  ok('选「用云端」生效（标题=云端版）',c9.remoteApplied===true);
  ok('合并后可撤销（undo 快照存在）',c9.undoAvailable===true);
  ok('设置页出现「撤销上次合并」按钮',c9.undoBtnShown===true);
  ok('撤销后回到本机版',c9.undoneBackToLocal===true);
  ok('撤销被消费（一次性）',c9.undoConsumed===true);
  ok('「两个都留」保留云端副本',c9.bothKept===true);
  ok('副本带冲突副本后缀',c9.bothSuffix===true);
  ok('退出登录清会话',c9.signedOut===true);

  sec('⑤ 首次同步定基（纯净机静默采用 / 非纯净弹选择）');
  const fp=o.first||{};
  ok('纯净（全 sample）判定正确',fp.localPristine===true);
  ok('纯净机静默采用云端',fp.pristineAdopted===true);
  ok('采用后 rev 对齐云端',fp.adoptRevSet===true);
  ok('采用后 dirty=false',fp.adoptClean===true);
  ok('非纯净首次拉取 → 弹「首次同步」',fp.firstModalShown===true);
  ok('弹窗含「采用云端数据」',fp.firstModalHasTake===true);
  ok('弹窗含「合并两边」',fp.firstModalHasMerge===true);
  ok('点「暂不处理」写入 firstDeclined',fp.declinedFlag===true);

  sec('⑥ 降级（未开通 → 门控 + 文案，不报错）');
  const dg=o.degrade||{};
  ok('清空配置 → 不可用',dg.blankUnusable===true);
  ok('未开通时推送/拉取被拦',dg.blankPullBlocked===true);
  ok('设置页显示「云服务尚未开通」',dg.sectionShowsUnconfigured===true);
  ok('未开通时不显示登录表单',dg.sectionNoLoginInput===true);
  ok('恢复配置后可用',dg.restored===true);

  sec('⑦ 手机端写权限白名单（S2.5）');
  const mb=o.mobile||{};
  ok('innerWidth 伪造技法可用',mb.fakeWorks===true);
  ok('任务勾选框在手机端可点（完成态白名单）',mb.taskCheckboxEnabled===true);
  ok('版本类记录在手机端可创建（v136）',mb.releaseCanCreate===true);
  ok('任务速建条可见（v136）',mb.taskQuickAddVisible===true);
  ok('任务「新建」按钮可见（v136）',mb.taskNewBtnVisible===true);
  ok('关卡编辑器打开（窄屏走弹窗）',mb.levelModalOpen===true);
  ok('关卡编辑器可写（v136）',mb.levelEditableInputs===true,{editable:mb.levelEditableInputs,count:mb.levelInputCount,open:mb.levelModalOpen,text:mb.levelBodyText});
  ok('关卡编辑器含可写字段',mb.levelInputCount>0,{count:mb.levelInputCount,open:mb.levelModalOpen});
  ok('关卡编辑器不再显示只读说明条',mb.levelNoHintbar===true);
  ok('任务编辑器全字段可写（v136）',mb.taskAllFieldsWritable===true&&mb.taskHasStatusSel===true,{all:mb.taskAllFieldsWritable,sel:mb.taskHasStatusSel,list:mb.taskPfList});
  ok('任务标题在手机端可写（v136）',mb.taskTitleWritable===true);
  ok('非全只读模块不显示说明条',mb.taskNoBanner===true);
  ok('行动编辑器可写（状态下拉在）',mb.actionHasStatusSelect===true&&mb.actionNoHintbar===true);
  ok('收藏编辑器：status 可写',mb.collectionStatusSelect===true);
  ok('移动端表格隐藏内联删除',mb.mobileTableDeleteHidden===true);
  ok('移动端看板隐藏推进/删除',mb.mobileBoardInlineHidden===true);
  ok('结局属性门槛显示折叠行',mb.reqfoldCount>=1);
  ok('收藏编辑器：kind 可写（v136）',mb.collectionKindWritable===true);
  ok('收藏编辑器：name 可写（v136）',mb.collectionNameWritable===true);
  ok('速建入口可写（v136）',mb.quickAddAllowed===true&&mb.taskCountIncreased===true);
  ok('创建权限：level/action/release 均可建（v136）',mb.allModulesCreate===true);
  ok('恢复桌面宽度后编辑器恢复可写',mb.desktopHasInputs===true&&mb.desktopNoHintbar===true);
  ok('innerWidth 已还原',mb.iwBack===true);

  sec('⑧ file:// 门控（已在线上域运行时另测）');
  const f9=f.filemode||{};
  ok('file:// 判为离线环境',f9.online===false&&f9.usable===false);
  ok('设置页说明「本地文件」模式',f9.showsLocalOnly===true);
  ok('不显示登录表单',f9.noLoginInputs===true);
  ok('状态文案给出解释',String(f9.statusText||'').indexOf('本地文件')>=0,f9.statusText);
  ok('推送/拉取被环境短路',f9.pullBlocked===true);

  console.log('');
  console.log('===== 阶段2（云同步）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
