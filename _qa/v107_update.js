// v107 真渲染：更新检查（只提示不安装）
//
// 判定（8 条）：版本比较、24h 节流、未配置态、发现新版、已是最新、网络失败、按钮在位、关于页可见。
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
  var R={checks:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
  function q(s){return document.querySelector(s)}
  function about(){var a=document.querySelector('#ntTree a.nav-link[data-page=settings]');if(a)a.click();window.__api.ui.setTab='about';window.__api.refreshAll();return document.querySelector('#ntPage').textContent||''}
  function stub(impl){window.fetch=impl}
  ready(function(){
    var A=window.__qaApi2, API=window.__api, U=A.update;
    (async function(){
      try{
        // ① 比较口径：只比主版本
        ck('① 版本比较：v999>v107，v107=v107，v106.3.1→106',
          U.compare('v999','v107')===true&&U.compare('v107','v107')===false&&U.major('v106.3.1')===106,
          [U.major('v107'),U.major('v106.3.1')].join(','));

        // ② 24h 节流
        var now=Date.now();
        ck('② 自动检查节流：23h 内不查，25h 查，从未查过要查',
          U.should(now-23*3600*1000,now)===false&&U.should(now-25*3600*1000,now)===true&&U.should(0,now)===true);

        // ③ 未配置：不请求、给出说明
        U.setUrl('');
        var st3=await U.check(true);
        ck('③ 未配置更新源：state=unconfigured 且关于页说明',st3==='unconfigured'&&about().indexOf('更新源未配置')>=0,st3);

        // ④ 发现新版：fetch 返回 v999 → 状态 new + 发布页链接
        U.setUrl('https://upd.test/latest.json');
        stub(function(){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve({version:'v999',url:'https://upd.test/rel/v999',notes:'x'})}})});
        var st4=await U.check(true);
        var t4=about();
        ck('④ 发现新版 v999：state=new，关于页有版本号与发布页链接',
          st4==='new'&&t4.indexOf('发现新版本 v999')>=0&&!!q('#ntPage a[target="_blank"]')&&String(q('#ntPage a[target="_blank"]').href).indexOf('upd.test/rel')>=0,st4);

        // ⑤ 已是最新
        stub(function(){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve({version:'v107',url:'',notes:''})}})});
        var st5=await U.check(true);
        ck('⑤ 云端 v107 = 本机 → 已是最新',st5==='current'&&about().indexOf('已是最新')>=0,st5);

        // ⑥ 网络失败：不抛、状态 error、关于页可见
        stub(function(){return Promise.reject(new Error('boom'))});
        var st6=await U.check(true);
        ck('⑥ 网络失败不抛异常：state=error 且关于页显示原因',
          st6==='error'&&about().indexOf('检查失败：boom')>=0,st6);

        // ⑦ 关于页有手动检查按钮
        ck('⑦ 关于页有「检查更新」按钮',!!q('#ntPage [data-act="updcheck"]'));

        // ⑧ 手动检查失败不弹错误弹窗（提示走 toast，不打断）
        ck('⑧ 失败不产生阻塞弹窗',!q('#modalRoot .modal'),'');
      }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
      var pre=document.createElement('pre');pre.id='__v107';pre.textContent=JSON.stringify(R);
      document.body.appendChild(pre);
    })();
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv107_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=20000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__v107">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, note] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (note ? '  → ' + note : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
