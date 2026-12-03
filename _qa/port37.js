// _qa/port37.js —— 【M2】外链与导出的端到端契约
//
// 为什么需要它：这两条在 WebView2 里都是「点了没反应」的静默失效 ——
//   · <a target="_blank"> 不拉起系统浏览器
//   · <a download> / showSaveFilePicker 拿不到文件，但页面照样弹「已导出」
// 探针要证明三件事：
//   ① 宿主模式下确实走了系统能力（save_text / open_url 被调用）
//   ② 传给系统的东西是合法的（JSON 能解析、URL 是 http(s)）
//   ③ **没有**偷偷走 FSA（把 showSaveFilePicker 换成计数器，它必须为 0）
//
// 手法同 port36：http 临时站点 + Edge headless dump DOM。
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

const MOCK = [
  '<script>',
  'window.__calls=[];',
  'window.__fsa=0;',
  "window.showSaveFilePicker=function(){window.__fsa++;return Promise.reject(new Error('mock: no fsa'))};",
  'window.showOpenFilePicker=window.showSaveFilePicker;',
  'window.__TAURI__={core:{invoke:function(cmd,args){',
  '  window.__calls.push({cmd:cmd,args:args});',
  "  if(cmd==='doc_info')return Promise.resolve({path:'C:/mock/data.json',exists:false,size:0,modified:0,has_backup:false,snapshots:0});",
  "  if(cmd==='doc_read')return Promise.resolve(null);",
  "  if(cmd==='doc_write')return Promise.resolve({path:'C:/mock/data.json',exists:true,size:1,modified:Date.now(),has_backup:false,snapshots:0});",
  "  if(cmd==='save_text')return Promise.resolve('C:/mock/Downloads/'+(args&&args.name));",
  "  if(cmd==='open_url')return Promise.resolve(null);",
  "  if(cmd==='reveal_path')return Promise.resolve(null);",
  '  return Promise.resolve(null);',
  '}}};',
  '</script>'
].join('\n');

const WRITER = [
  '<script>',
  '(function(){',
  "  var ext=document.createElement('a');",
  "  ext.id='__ext_link';ext.href='https://example.com/m2-probe';ext.target='_blank';",
  "  ext.textContent='ext';document.body.appendChild(ext);",
  '  function callOf(name){',
  '    var hit=null;',
  '    (window.__calls||[]).forEach(function(c){if(c.cmd===name&&!hit)hit=c});',
  '    return hit;',
  '  }',
  '  function finish(R){',
  "    var pre=document.createElement('pre');pre.id='__qa_out';",
  "    pre.textContent=JSON.stringify(R);document.body.appendChild(pre);",
  '  }',
  '  function collect(){',
  '    var R={};',
  "    R.calls=(window.__calls||[]).map(function(c){return c.cmd});",
  "    var sv=callOf('save_text'), ou=callOf('open_url');",
  '    R.hasSave=!!sv;',
  "    R.saveName=(sv&&sv.args&&sv.args.name)||'';",
  '    R.saveJsonOk=false;',
  "    if(sv&&sv.args&&typeof sv.args.content==='string'){",
  '      try{JSON.parse(sv.args.content);R.saveJsonOk=true}catch(e){}',
  '    }',
  '    R.hasOpen=!!ou;',
  "    R.openUrl=(ou&&ou.args&&ou.args.url)||'';",
  '    R.fsaCalls=window.__fsa||0;',
  "    R.toastText=(document.getElementById('toast')||{}).textContent||'';",
  "    R.btnSeen=window.__btnSeen||'';",
  '    finish(R);',
  '  }',
  '  function clickExt(){',
  "    var a=document.getElementById('__ext_link');",
  '    if(a)a.click();',
  '    setTimeout(collect,700);',
  '  }',
  '  function clickBackup(){',
  "    var btn=document.getElementById('btnBackup2');",
  "    window.__btnSeen=btn?'found':'missing';",
  '    if(btn)btn.click();',
  '    setTimeout(clickExt,900);',
  '  }',
  '  setTimeout(clickBackup,1200);',
  '})();',
  '<' + '/script>'
].join('\n');

const src = fs.readFileSync(APP, 'utf8');
let page = src.replace('<head>', '<head>\n' + MOCK);
page = page.replace('</body>', WRITER + '\n</body>');

const server = http.createServer(function (req, res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page);
});

server.listen(0, '127.0.0.1', function () {
  const port = server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wbqa_p37_'));
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
    '--virtual-time-budget=20000', '--dump-dom',
    'http://127.0.0.1:' + port + '/'], { stdio: ['ignore', 'pipe', 'pipe'] });

  let dom = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', function (x) { dom += x });
  const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 150000);

  p.on('close', function () {
    clearTimeout(kill);
    server.close();
    const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
    if (!m) {
      console.log('NO_OUTPUT');
      console.log(dom.slice(0, 300));
      process.exit(2);
    }
    const o = JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

    let pass = 0, fail = 0;
    function ok(name, cond, extra) {
      if (cond) { pass++; console.log('  [PASS] ' + name) }
      else { fail++; console.log('  [FAIL] ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')) }
    }

    console.log('===== M2 外链与导出：端到端契约 =====');
    console.log('  调用序列: ' + (o.calls || []).join(' → '));
    console.log('  导出按钮: ' + (o.btnSeen || '?'));

    ok('导出走了系统能力（save_text 被调用）', o.hasSave === true);
    ok('导出文件名是 .json', /\.json$/i.test(o.saveName || ''), o.saveName);
    ok('导出的内容是合法 JSON', o.saveJsonOk === true);
    ok('外链走了系统能力（open_url 被调用）', o.hasOpen === true);
    ok('外链只放行 http(s)', /^https?:\/\//i.test(o.openUrl || ''), o.openUrl);
    ok('没有偷偷走 FSA（showSaveFilePicker 零调用）', o.fsaCalls === 0, o.fsaCalls);
    ok('导出后给了明确反馈（toast 含「已导出」）', (o.toastText || '').indexOf('已导出') >= 0, o.toastText);

    console.log('\n===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
    process.exit(fail ? 1 : 0);
  });
});
