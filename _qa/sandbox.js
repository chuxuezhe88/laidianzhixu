// _qa/sandbox.js —— 【2026-10-31·内嵌预览】沙箱 iframe 下的数据进出回归 runner
// 事故：页面被套进 <iframe sandbox> 预览后，点「连接数据文件 / 打开已有文件 / 另存为备份」
//   全报 "Sandboxed documents aren't allowed to show a file picker."（Promise 异步拒绝 SecurityError）。
// 本 runner 把应用副本放进 **真实沙箱 iframe**（sandbox="allow-scripts allow-same-origin"，
//   = WorkBuddy 预览面板的形态）里实跑，验证：
//   ① 三个按钮不再抛未捕获异常，而是给出中文提示 + 自动打开「数据中转」文本面板；
//   ② 文本面板能真的把数据导出成文本、把文本载回来；
//   ③ 用户点「取消」（AbortError）时完全静默。
// 用法：node _qa/sandbox.js    （RAW=1 打印原始 JSON；QA_APP=路径 指向变异副本）
// 注意：绝不能在**非沙箱**页面里调用真实 showSaveFilePicker 去"验证失败"——
//   那里会等一个永不出现的原生对话框，把无头 Edge 挂死。沙箱 iframe 是唯一安全的验证位置。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

// ---- 1. 注入内部 API（仅测试副本；不改产物文件）----
const api = [
  'function __qaExpose(){',
  '  window.__api={ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    getData:function(){return data},',
  '    inSandbox:inSandbox,fsErrInfo:fsErrInfo,fsErrRoute:fsErrRoute,',
  '    openJsonPanel:openJsonPanel,jsonCopyText:jsonCopyText,jsonLoadText:jsonLoadText,',
  '    emptyData:emptyData,normalize:normalize,looksLikeDataDoc:looksLikeDataDoc,',
  '    closeModal:closeModal};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s = fs.readFileSync(APP, 'utf8');
if (s.indexOf('/* QA-EXPOSE-ANCHOR */') < 0) throw new Error('QA 锚点缺失：页面里的 QA-EXPOSE-ANCHOR 标记不见了');
s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');

// ---- 2. 注入沙箱探针 ----
const probe = fs.readFileSync(path.join(__dirname, 'sandbox_probe.js'), 'utf8');
if (s.indexOf('</body>') < 0) throw new Error('</body> anchor not found');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa_sandbox_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const appFile = path.join(tmp, 'app.html');
fs.writeFileSync(appFile, s, 'utf8');

// ---- 3. 宿主页：把应用副本放进真实 sandbox iframe，只靠 postMessage 收结果 ----
// 用 postMessage 而不是 parent 直接读 iframe.contentDocument：即使 file:// 跨文档访问被拦，
// 结果照样回得来（探针在 iframe 内部自跑，不依赖父页的权限）。
const host = [
  '<!doctype html><html><head><meta charset="utf-8"><title>sandbox harness</title></head><body>',
  '<iframe id="__f" sandbox="allow-scripts allow-same-origin" src="app.html"',
  ' style="width:1200px;height:820px;border:1px solid #ccc"></iframe>',
  '<script>',
  'window.addEventListener("message",function(e){',
  '  var d=e.data;',
  '  if(typeof d!=="string"||d.indexOf("__QA_SANDBOX__")!==0)return;',
  '  if(document.getElementById("__qa_out"))return;',
  '  var pre=document.createElement("pre");pre.id="__qa_out";',
  '  pre.textContent=d.slice("__QA_SANDBOX__".length);',
  '  document.body.appendChild(pre);',
  '});',
  '<' + '/script>',
  '</body></html>'
].join('\n');
const hostFile = path.join(tmp, 'host.html');
fs.writeFileSync(hostFile, host, 'utf8');

// ---- 4. 跑无头 Edge（虚拟时间让 setTimeout 秒级走完）----
const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1280,900',
  '--virtual-time-budget=40000', '--dump-dom',
  'file:///' + hostFile.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '';
let stderr = '';
p.stdout.setEncoding('utf8');
p.stdout.on('data', function (d) { dom += d });
p.stderr.setEncoding('utf8');
p.stderr.on('data', function (d) { stderr += d });
let reported = false;
const kill = setTimeout(function () {
  // ⚠️ 见 file 头的说明：无头 Edge 在下载/对话框上会挂住不退。SIGTERM 在 Windows 上未必生效，
  //   实测并发 8 个批次时曾出现「kill 之后 close 永不触发」→ 整个 runner 被 batch 的 20 分钟
  //   超时杀掉（exit=null），结果既没出来也没报错。所以这里补一道硬兜底。
  try { p.kill() } catch (e) { }
  setTimeout(function () { finalize('force-after-kill') }, 20000);
}, Number(process.env.QA_EXIT_BUDGET || 240000));

function finalize(reason) {
  if (reported) return;
  reported = true;
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) {
    console.log('NO_OUTPUT（探针没有回传结果）' + (reason ? ' —— ' + reason : ''));
    console.log('--- dom head ---');
    console.log(dom.slice(0, 600));
    if (stderr.trim()) { console.log('--- stderr head ---'); console.log(stderr.slice(0, 600)) }
    process.exit(2);
  }
  const raw = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  let o;
  try { o = JSON.parse(raw) } catch (e) {
    console.log('BAD_JSON: ' + e.message);
    console.log(raw.slice(0, 800));
    process.exit(2);
  }
  if (process.env.RAW === '1') console.log(JSON.stringify(o, null, 1));
  report(o);
}
p.on('close', function () { finalize(null) });

let pass = 0, fail = 0;
function report(o) {
  console.log('===== 【内嵌预览·沙箱 iframe】文件选择器兜底（真实 sandbox iframe 实跑）=====');
  console.log('  沙箱判定 self!==top = ' + o.sandboxed);
  if (!o.sandboxed) {
    console.log('  [FAIL] 环境不成立：应用没有被放进沙箱 iframe，本次结果无意义');
    process.exit(2);
  }
  // 真实浏览器给出的拒绝原文：这是判断「分类对不对」的唯一现实依据，必须打出来。
  (o.real || []).forEach(function (r, i) {
    console.log('  真实拒绝#' + (i + 1) + ' [' + r.api + '] ' + r.name + ': ' + r.message);
  });
  (o.steps || []).forEach(function (st) {
    if (st.ok) { pass++; console.log('  [PASS] ' + st.name) }
    else {
      fail++;
      console.log('  [FAIL] ' + st.name + (st.extra === null ? '' : ' -> ' + JSON.stringify(st.extra)));
    }
  });
  if (o.err) { fail++; console.log('  [FAIL] 探针异常: ' + o.err) }
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
}
