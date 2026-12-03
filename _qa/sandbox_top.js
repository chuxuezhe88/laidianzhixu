// _qa/sandbox_top.js —— 【2026-10-31】顶层窗口（非沙箱）回归 runner
// 与 _qa/sandbox.js（沙箱 iframe）配对：一边证明「沙箱里能兜底」，一边证明
// 「顶层窗口里的原有文件路径没被这次改动带歪」。
// 用法：node _qa/sandbox_top.js   （RAW=1 打印原始 JSON；QA_APP=路径 指向变异副本）
//
// ⚠️【2026-10-31 · QA 修订】上一版 runner 会「打印 14 通过 / 0 失败，但永不退出」：
//   探针里的「导出 JSON」真的点了 <a download>，无头 Edge 会一直挂着一个下载不放，
//   --dump-dom 早已把 DOM 写到 stdout，进程却不肯结束 → 只能靠下面的看门狗 kill，
//   于是每次耗时 = 看门狗时长；外层若用更短的超时（120s）先杀掉 node，
//   stdout 还没 flush → 得到 0 字节。**「14/0」这个结论本身没错，但它是被 kill 出来的**，
//   在没有输出的情况下和「跑挂了」无法区分。现在：
//     ① 探针把 <a download>.click() 桩成记录器（不真下载），进程能自行退出；
//     ② runner 若真的走到看门狗，把「未能自行退出」记为一条明确失败（exit 1），
//        而不是带着一张全绿的报表 exit 0。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');
const EXIT_BUDGET = Number(process.env.QA_EXIT_BUDGET || 90000);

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
s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');

const probe = fs.readFileSync(path.join(__dirname, 'sandbox_top_probe.js'), 'utf8');
if (s.indexOf('</body>') < 0) throw new Error('</body> anchor not found');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa_sbxtop_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1280,900',
  '--virtual-time-budget=20000', '--dump-dom',
  'file:///' + file.replace(/\\/g, '/') + (process.env.QA_NO_STUB === '1' ? '?qaNoStub=1' : '')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '';
let stderr = '';
let killed = false;
p.stdout.setEncoding('utf8');
p.stdout.on('data', function (d) { dom += d });
p.stderr.setEncoding('utf8');
p.stderr.on('data', function (d) { stderr += d });
const kill = setTimeout(function () { killed = true; try { p.kill() } catch (e) { } }, EXIT_BUDGET);

p.on('close', function () {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) {
    console.log('NO_OUTPUT（探针没有回传结果）');
    if (killed) console.log('  [!!] 浏览器在看门狗（' + EXIT_BUDGET + 'ms）内没有自行退出 —— 疑似触发了真实下载/原生对话框');
    console.log('--- dom head ---');
    console.log(dom.slice(0, 600));
    if (stderr.trim()) { console.log('--- stderr head ---'); console.log(stderr.slice(0, 600)) }
    process.exit(2);
  }
  const raw = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  let o;
  try { o = JSON.parse(raw) } catch (e) {
    console.log('BAD_JSON: ' + e.message); console.log(raw.slice(0, 800)); process.exit(2);
  }
  if (process.env.RAW === '1') console.log(JSON.stringify(o, null, 1));
  report(o);
});

let pass = 0, fail = 0;
function report(o) {
  console.log('===== 【顶层窗口·非沙箱】原有文件路径回归（不许被沙箱兜底带歪）=====');
  console.log('  self!==top = ' + o.sandboxed + '（期望 false）');
  if (o.sandboxed !== false) {
    console.log('  [FAIL] 环境不成立：本页不是顶层窗口，结果无意义');
    process.exit(2);
  }
  (o.steps || []).forEach(function (st) {
    if (st.ok) { pass++; console.log('  [PASS] ' + st.name) }
    else { fail++; console.log('  [FAIL] ' + st.name + (st.extra === null ? '' : ' -> ' + JSON.stringify(st.extra))) }
  });
  if (o.err) { fail++; console.log('  [FAIL] 探针异常: ' + o.err) }
  if (killed) { fail++; console.log('  [FAIL] 浏览器未能自行退出（看门狗 ' + EXIT_BUDGET + 'ms 兜的底）：本轮报表不可作为通过依据') }
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
}
