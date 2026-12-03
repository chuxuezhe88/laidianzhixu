// _qa/port36.js —— 【M1】宿主数据文件（Tauri 桥）端到端契约
//
// 为什么需要它：M1 之后「数据不丢」靠的是「页面 ↔ Rust 桥」这条链路，
//   而 Rust 侧只有单测（cargo test 4/4），页面侧只有静态断言。
//   真正会出问题的是**接缝**：桥名认没认出来、启动有没有去读宿主、读到之后有没有真的用上。
//   这里用 mock 的 __TAURI__ 把接缝跑一遍 —— 不需要 GUI，也不需要 Rust 编译。
//
// 手法：http 起一个临时站点（不是 file://，因为 file:// 下 localStorage 可能被禁，
//   会污染「宿主优先 vs 本地优先」的判断），Edge headless 打开后 dump DOM。
//
// ⚠️ 判据一律读 #ntPage 而不是 document.body：
//   body.textContent 会把注入的 <script> 源码也算进去 —— 探针自己写的
//   '__HOST_MARK__' 与 'RUN_MODE_TXT={shell:…}' 就在里面，会让断言**恒真**（实测踩过）。
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
// 支持 QA_APP 指向变异副本（变异自证用）
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

const d = new Date();
const pad = function (n) { return (n < 10 ? '0' : '') + n };
const TODAY = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

const MOCK_DOC = JSON.stringify({
  dev: {
    actions: [{
      id: 'mock_a1', name: '__HOST_MARK__行动', status: '待办',
      startDate: TODAY, dueDate: TODAY, dailyIds: '',
      updatedAt: 1, deletedAt: ''
    }]
  }
});

function buildPage(src) {
  const mock = [
    '<script>',
    'window.__calls=[];',
    'window.__MOCK_DOC=' + JSON.stringify(MOCK_DOC) + ';',
    'window.__TAURI__={core:{invoke:function(cmd,args){',
    '  window.__calls.push({cmd:cmd,hasArgs:!!args});',
    "  if(cmd==='doc_info')return Promise.resolve({path:'C:/mock/data.json',exists:true,size:100,modified:1,has_backup:true,snapshots:2});",
    "  if(cmd==='doc_read')return Promise.resolve(window.__MOCK_DOC);",
    "  if(cmd==='doc_write'){window.__WROTE=args&&args.content;return Promise.resolve({path:'C:/mock/data.json',exists:true,size:999,modified:Date.now(),has_backup:true,snapshots:3});}",
    '  return Promise.resolve(null);',
    '}}};',
    '</script>'
  ].join('\n');

  let s = src.replace('<head>', '<head>\n' + mock);

  const writer = [
    '<script>',
    '(function(){',
    "  function pageText(){var el=document.getElementById('ntPage');return el?el.textContent:''}",
    '  function finish(R){',
    "    var pre=document.createElement('pre');pre.id='__qa_out';",
    "    pre.textContent=JSON.stringify(R);document.body.appendChild(pre);",
    '  }',
    '  function collect(){',
    '    var R={};',
    "    R.calls=(window.__calls||[]).map(function(c){return c.cmd});",
    "    R.hasInfo=R.calls.indexOf('doc_info')>=0;",
    "    R.hasRead=R.calls.indexOf('doc_read')>=0;",
    "    R.hasWrite=R.calls.indexOf('doc_write')>=0;",
    "    R.markInDom=pageText().indexOf('__HOST_MARK__')>=0;",
    '    R.wroteJson=true;',
    "    if(window.__WROTE){try{JSON.parse(window.__WROTE)}catch(e){R.wroteJson=false}}",
    "    var nav=document.querySelector('.nav-link[data-page=\"settings\"]');",
    '    if(nav)nav.click();',
    // 能力面板在「数据与备份」格，默认落在「账户」，要再切一层
    '    setTimeout(function(){',
    "      var tab=document.querySelector('[data-settab=\"data\"]');",
    '      if(tab)tab.click();',
    '      setTimeout(function(){',
    "        R.shellText=pageText().indexOf('当前运行方式：桌面应用')>=0;",
    '        finish(R);',
    '      },600);',
    '    },500);',
    '  }',
    '  setTimeout(collect,2000);',
    '})();',
    '<' + '/script>'
  ].join('\n');
  s = s.replace('</body>', writer + '\n</body>');
  return s;
}

const page = buildPage(fs.readFileSync(APP, 'utf8'));

const server = http.createServer(function (req, res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page);
});

server.listen(0, '127.0.0.1', function () {
  const port = server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wbqa_p36_'));
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
    '--virtual-time-budget=12000', '--dump-dom',
    'http://127.0.0.1:' + port + '/'], { stdio: ['ignore', 'pipe', 'pipe'] });

  let dom = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', function (x) { dom += x });
  const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 120000);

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

    console.log('===== M1 宿主数据文件：端到端契约 =====');
    console.log('  调用序列: ' + (o.calls || []).join(' → '));

    ok('启动时先问宿主信息（doc_info）', o.hasInfo === true);
    ok('启动时读宿主数据（doc_read）', o.hasRead === true);
    ok('宿主数据被页面真正用上（默认视图渲染出标记行动）', o.markInDom === true);
    ok('能力面板显示「当前运行方式：桌面应用」', o.shellText === true, o.shellText);
    ok('有落盘调用（doc_write）且内容是合法 JSON', o.hasWrite === true && o.wroteJson === true, { write: o.hasWrite, json: o.wroteJson });

    console.log('\n===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
    process.exit(fail ? 1 : 0);
  });
});
