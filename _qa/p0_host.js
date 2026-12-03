// _qa/p0_host.js —— P0-A·桌面版：宿主数据文件坏了的时候，不许用示例数据把它盖掉
//
// 为什么单独一条：这条路径**无头浏览器默认走不到**（hostBridge() 在浏览器里返回 null）。
//   而桌面壳（Tauri / WebView2）走的就是它：读 %APPDATA%\data.json → 解析失败 → 旧代码 seed →
//   任何一次保存就把示例数据写进那份"也许还能救"的文件。和浏览器存储那个 bug 是同一个形状。
//
// 做法：在页面里注入一个假的 WBHost 桥（readDoc 按场景返回坏/好内容），跑三种启动：
//   A 坏文件 + 本机无数据   → 必须进恢复态，且**一次 writeDoc 都不许发生**
//   B 坏文件 + 本机有数据   → 允许接管（写本机数据），但**原文必须先进隔离键**，状态栏要说实话
//   C 好文件               → 正常从文件加载，不写、不恢复
//
// 判定（7 条），退出码 0/1，进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const HTML = fs.readFileSync(APP, 'utf8');

// 本机数据（场景 B 预置进 localStorage 槽）
const LOCAL_DOC = JSON.stringify({
  version: 1,
  dev: { tasks: [{ id: 'loc-1', title: '本机数据', updatedAt: 1, deletedAt: '' }] },
});
// 宿主文件（场景 C）
const HOST_DOC = JSON.stringify({
  version: 1,
  dev: { tasks: [{ id: 'host-1', title: '云文件任务', updatedAt: 1, deletedAt: '' }] },
});

function buildPage(mode) {
  const stub = `<script>
(function(){
  var m=${JSON.stringify(mode)};
  window.__hostLog={writes:0,reads:0,lastLen:0,reveals:0,revealPath:''};
  var file='';
  if(m==='corrupt-empty'||m==='corrupt-local'){
    file='{"version":1,"dev":{"tasks":[';          // 半截 JSON：写到一半的形态
  } else if(m==='null-size'){
    file=null;                                      // 桌面壳真实路径：主文件与备份都坏 → doc_read 返回 None
  } else {
    file=${JSON.stringify(HOST_DOC)};
  }
  if(m==='corrupt-local'){
    try{
      localStorage.setItem('wb_xiren_data_A',${JSON.stringify(LOCAL_DOC)});
      localStorage.setItem('wb_xiren_ptr_v1','A');
    }catch(e){}
  }
  window.WBHost={
    // null-size 场景：文件存在（size>0）但内容读不出来 —— 正是 Rust 侧返回 None 的样子
    info:function(){return Promise.resolve({path:'C:/fake/data.json',exists:true,
      size:m==='null-size'?27403:0,modified:m==='null-size'?1:0,has_backup:false,snapshots:0})},
    readDoc:function(){window.__hostLog.reads++;return Promise.resolve(file)},
    reveal:function(p){window.__hostLog.reveals++;window.__hostLog.revealPath=String(p||'')},
    writeDoc:function(txt){var s=String(txt);window.__hostLog.writes++;window.__hostLog.lastLen=s.length;
      window.__hostLog.lastHasHost=s.indexOf('云文件任务')>=0;
      window.__hostLog.lastHasLocal=s.indexOf('本机数据')>=0;
      window.__hostLog.lastHasSeed=/示例/.test(s);
      return Promise.resolve({path:'C:/fake/data.json',modified:1})},
    openUrl:function(){return Promise.resolve()},
    saveText:function(){return Promise.resolve()}
  };
})();
</script>`;

  const probe = `<script>
(function(){
  setTimeout(function(){
    var out={mode:${JSON.stringify(mode)}};
    try{
      out.recover=!!document.querySelector('#recoverRoot');
      out.recoverText=(document.querySelector('#recoverRoot')||{}).textContent||'';
      out.writes=window.__hostLog.writes;
      out.reads=window.__hostLog.reads;
      out.lastHasHost=!!window.__hostLog.lastHasHost;
      out.lastHasLocal=!!window.__hostLog.lastHasLocal;
      out.lastHasSeed=!!window.__hostLog.lastHasSeed;
      var ck=0;try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('wb_xiren_corrupt_')===0)ck++}}catch(e){}
      out.corruptKeys=ck;
      var Q=window.__qaApi2;
      out.tasks=Q&&Q.getData?Q.getData().dev.tasks.map(function(t){return t.title}):null;
      out.status=(document.querySelector('#backupTime')||{}).textContent||'';
      // 「打开数据文件所在文件夹」：宿主壳才有的自救入口（读不出原文时唯一能指路的东西）
      var rv=document.querySelector('#recoverRoot [data-recov="reveal"]');
      out.hasReveal=!!rv;
      if(rv)rv.click();
      out.reveals=window.__hostLog.reveals;
      out.revealPath=window.__hostLog.revealPath;
    }catch(e){out.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__p0h';pre.textContent=JSON.stringify(out);
    document.body.appendChild(pre);
  },1800);
})();
</script>`;

  // 顺序：产品 → 宿主桥桩（必须在 DOMContentLoaded 之前）→ 判定探针
  let html = HTML;
  const at = html.lastIndexOf('</body>');
  html = html.slice(0, at) + stub + probe + html.slice(at);
  return html;
}

function run(mode) {
  return new Promise((resolve) => {
    const tmp = path.join(os.tmpdir(), 'wbp0h_' + mode + '_' + Date.now());
    fs.mkdirSync(tmp, { recursive: true });
    const file = path.join(tmp, 'app.html');
    fs.writeFileSync(file, buildPage(mode), 'utf8');
    const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
      '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
      '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    let dom = '';
    p.stdout.on('data', (x) => (dom += x));
    setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
    p.on('close', () => {
      const m = dom.match(/<pre id="__p0h">([\s\S]*?)<\/pre>/);
      if (!m) return resolve({ mode, fatal: '探针无输出' });
      try { resolve(JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))) }
      catch (e) { resolve({ mode, fatal: '解析失败 ' + e.message }) }
    });
  });
}

(async () => {
  const A = await run('corrupt-empty');
  const B = await run('corrupt-local');
  const C = await run('good');
  const D = await run('null-size');

  const checks = [
    ['A 坏文件+本机空：进恢复态', A.recover === true, A.fatal || ('recover=' + A.recover)],
    ['A 坏文件+本机空：一次 writeDoc 都没有（没有拿示例数据覆盖）', A.writes === 0, 'writes=' + A.writes],
    ['A 恢复态点名「宿主数据文件」', /宿主数据文件/.test(A.recoverText || ''), (A.recoverText || '').slice(0, 40)],
    ['B 坏文件+本机有数据：接管且不用示例数据',
      B.recover !== true && (B.tasks || []).indexOf('本机数据') >= 0 && B.lastHasSeed !== true, JSON.stringify(B.tasks)],
    ['B 原文已隔离（corrupt 键 ≥1）', (B.corruptKeys || 0) >= 1, 'corruptKeys=' + B.corruptKeys],
    ['B 回写的是本机数据（不是示例数据）', B.lastHasLocal === true, 'writes=' + B.writes],
    ['B 状态栏说明「已用本机数据接管」', /接管/.test(B.status || ''), (B.status || '').slice(0, 30)],
    // C：宿主文件本身是好的 → 从文件加载；允许有回写（ensureAutoReports 会补当天日报），
    //   但**写回去的内容必须还是宿主数据**，不能被示例数据顶掉。
    ['C 好文件：从文件加载，且任何回写都不是示例数据',
      C.recover !== true && (C.tasks || []).indexOf('云文件任务') >= 0 && C.lastHasSeed !== true,
      JSON.stringify({ tasks: C.tasks, writes: C.writes, seed: C.lastHasSeed })],
    // D：桌面壳的**真实**失败路径 —— Rust 侧把坏数据过滤成 None，JS 只能靠 info.size 判
    ['D 文件在但读不出来（size>0 + readDoc=null）：进恢复态', D.recover === true, 'recover=' + D.recover],
    ['D 同样一次 writeDoc 都没有', D.writes === 0, 'writes=' + D.writes],
    ['D 恢复态显示文件路径并给出「打开文件夹」', /C:\/fake\/data\.json/.test(D.recoverText || '') && D.hasReveal === true,
      (D.recoverText || '').slice(0, 50)],
    ['D 点「打开文件夹」真的调到了 reveal 桥', D.reveals === 1 && D.revealPath === 'C:/fake/data.json',
      'reveals=' + D.reveals + ' path=' + D.revealPath],
  ];

  let bad = 0;
  for (const [name, ok, extra] of checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + extra : ''));
  }
  console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
})();
