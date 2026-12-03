// _qa/p0_coldstart.js —— P0-A 冷启动：带着坏数据真的重新加载一次，页面必须进恢复态
//
// 为什么单独一条：p0_guard.js 测的是各个单元（slotRead / loadLocalStrict / startRecovery），
//   但真正会抹掉用户数据的路径是 **页面加载 → boot → seed → 500ms 后写回**。
//   单元全绿也可能因为某个中间接线被改回去而让这条路径复活，所以必须有一次「真的 reload」。
//
// 做法（一次浏览器启动里两个文档）：
//   ① 首次加载：探针把 A 槽写成半截 JSON、指针指向 A，把快照存进 sessionStorage，然后 location.reload()
//   ② 再次加载：应用已经 boot 过 —— 断言恢复态出现、槽内容零变化、隔离键 +1、工作台没被示例数据填满
//
// 判定（3 条）：
//   ① #recoverRoot 存在（真的进了恢复态，而不是照常启动）
//   ② 两槽内容与指针对比首屏快照零变化（没有 seed、没有写回）
//   ③ 损坏原文被隔离 1 份，且工作台主体没有被示例数据填满
//
// 退出码：0 通过 / 1 失败。进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');

const PROBE = `
(function(){
  var KEY='wb_p0_cold';
  function seen(){try{return sessionStorage.getItem(KEY)}catch(e){return null}}
  function put(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function del(k){try{localStorage.removeItem(k)}catch(e){}}
  function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
  if(!seen()){
    try{sessionStorage.setItem(KEY,'1')}catch(e){}
    put('wb_xiren_data_A','{"version":87,"dev":{');     // 半截 JSON：写到一半的形态
    del('wb_xiren_data_B');
    put('wb_xiren_ptr_v1','A');
    del('wb_xiren_data_v1');
    try{sessionStorage.setItem(KEY+':snap',JSON.stringify({A:get('wb_xiren_data_A'),P:get('wb_xiren_ptr_v1')}))}catch(e){}
    location.reload();
    return;
  }
  setTimeout(function(){
    var snap=null;
    try{snap=JSON.parse(sessionStorage.getItem(KEY+':snap')||'null')}catch(e){}
    var A=get('wb_xiren_data_A'),P=get('wb_xiren_ptr_v1');
    var corrupt=0;
    try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('wb_xiren_corrupt_')===0)corrupt++}}catch(e){}
    var page=document.querySelector('#ntPage');
    var out={overlay:!!document.querySelector('#recoverRoot'),
      slotsKept:!!(snap&&snap.A===A&&snap.P===P),
      corrupt:corrupt,
      ntPageLen:page?(page.textContent||'').trim().length:-1};
    var pre=document.createElement('pre');pre.id='__p0c';pre.textContent=JSON.stringify(out);
    document.body.appendChild(pre);
  },1500);
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp0c_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p0c">([\s\S]*?)<\/pre>/);
  if (!m) {
    console.log('✗ 探针无输出（reload 后页面没跑到判定阶段）');
    process.exit(1);
  }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  const checks = [
    ['① 冷启动进恢复态（#recoverRoot 在）', r.overlay === true, r.overlay ? '' : '页面照常启动了 —— 守卫没接上'],
    ['② 两槽与指针零变化（没 seed、没写回）', r.slotsKept === true, r.slotsKept ? '' : '槽被改写了'],
    ['③ 原文隔离 1 份 + 工作台未被示例数据填满', r.corrupt === 1 && r.ntPageLen <= 0,
      '隔离 ' + r.corrupt + ' 份 / #ntPage ' + r.ntPageLen + ' 字符'],
  ];
  let bad = 0;
  for (const [name, ok, extra] of checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + extra : ''));
  }
  console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
