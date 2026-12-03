#!/usr/bin/env node
// tools/release.mjs —— 一条命令完成「构建 → 校验 → 门禁 → 打包 → 签名 → 安装 → 冒烟」
// （docs/release.md §2 的自动化）
//
// 为什么需要它：发布路径原先是一串手工 pwsh，每一步都有实测踩过的坑，且**没有一个地方**把它们写死：
//   ① 安装器对同版本静默跳过（exit 0 但没写入）→ 这里不用安装器，直接覆盖 exe + 逐字节比对
//   ② 重新打包后签名丢失 → 签完立刻验 AuthenticodeSignature = Valid
//   ③ 残留进程锁住 WebView2 配置（0x800700AA）→ 先 kill worklife 与它派生的 msedgewebview2
//   ④ 制品指纹与源码不符 → 前置 build --check，不一致直接停
//   ⑤ 装机后白屏（CSP/内联样式踩过）→ 装机后 CDP 冒烟：侧栏项数 / 页面内容 / 遮罩不可见 / __api 存在
//   ⑥ 版本号未对齐（package.json major 与 APP_VERSION）→ 预检直接红
//
// 用法：
//   node tools/release.mjs                 # 全流程（含快速门禁 24 步）
//   node tools/release.mjs --full          # 门禁跑全量（+core 17 套件 +mut_audit，约 11 分钟）
//   node tools/release.mjs --skip-gate     # 门禁已单独跑过时用（仍跑 build/check）
//   node tools/release.mjs --no-install    # 纯工具/文档改动、制品未变时用（只跑 0–3 步）
//   node tools/release.mjs --dry-run       # 只做预检并打印计划，不产生任何副作用
//   node tools/release.mjs --install-dir "D:\\path\\to\\app" --port 9333 --allow-dirty
//
// 退出码：0 全绿；1 某一步失败（输出里标出第几步与原因）。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IS_WIN = process.platform === 'win32';
const NPX = IS_WIN ? 'npx.cmd' : 'npx';

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const opt = (name, dflt) => {
  const i = argv.findIndex((a) => a === name || a.startsWith(name + '='));
  if (i < 0) return dflt;
  const a = argv[i];
  if (a.includes('=')) return a.slice(a.indexOf('=') + 1);
  return argv[i + 1] != null ? argv[i + 1] : dflt;
};
const DRY = has('--dry-run');
const SKIP_GATE = has('--skip-gate');
const FULL_GATE = has('--full');
const NO_INSTALL = has('--no-install');
const ALLOW_DIRTY = has('--allow-dirty');   // 兼容旧参数名：现在默认就允许脏树
const REQUIRE_CLEAN = has('--require-clean');
const PORT = Number(opt('--port', '9333'));
const INSTALL_DIR = opt(
  '--install-dir',
  process.env.LDZX_INSTALL_DIR || 'D:\\Program Files (x86)\\来点秩序'
);
const INSTALL_EXE = path.join(INSTALL_DIR, 'worklife.exe');
const BUILD_EXE = path.join(ROOT, 'native', 'windows', 'src-tauri', 'target', 'release', 'worklife.exe');
const SIGNCONF = path.join(ROOT, 'native', 'windows', 'src-tauri', 'tauri.conf.json');

// ---------- 小工具 ----------
const results = [];
const t0 = Date.now();
function step(name, fn) {
  const s = Date.now();
  let ok = true, note = '';
  try { note = fn() || ''; } catch (e) { ok = false; note = (e && e.message) || String(e); }
  results.push({ name, ok, ms: Date.now() - s, note });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (note ? '  → ' + note : ''));
  return ok;
}
function fail(msg) { throw new Error(msg); }
function run(cmd, args, opts = {}) {
  // Windows 上 .cmd/.bat 不能直接 spawn（CVE-2024-27980 之后 Node 会 EINVAL）→ 走 cmd /c
  const isCmd = /\.(cmd|bat)$/i.test(cmd);
  const realCmd = isCmd ? (process.env.ComSpec || 'cmd.exe') : cmd;
  const realArgs = isCmd
    ? ['/d', '/s', '/c', [cmd].concat(args.map((a) => (/\s/.test(a) ? '"' + a + '"' : a))).join(' ')]
    : args;
  const r = spawnSync(realCmd, realArgs, {
    cwd: opts.cwd || ROOT,
    stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: Object.assign({}, process.env, opts.env || {}),
    shell: false,
  });
  if (r.error) fail(cmd + ' 无法启动：' + r.error.message);
  if (opts.wantOut) return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
  if (r.status !== 0) fail(cmd + ' ' + args.join(' ') + ' 退出码 ' + r.status);
  return { code: r.status };
}
function pwsh(script) {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).trim() };
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app', '10-LS_KEY.js'), 'utf8');
  const m = src.match(/var APP_VERSION='(v\d+)';/);
  if (!m) fail('src 里找不到 APP_VERSION');
  return { pkg, app: m[1] };
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---------- 0. 预检 ----------
function preflight() {
  const v = readVersion();
  const pkgMajor = String(v.pkg).split('.')[0];
  const appMajor = v.app.replace(/^v/, '');
  if (pkgMajor !== appMajor) fail('版本号未对齐：package.json=' + v.pkg + ' · APP_VERSION=' + v.app);

  const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  const dirtyLines = (dirty.stdout || '').trim().split('\n').filter(Boolean).length;
  if (dirtyLines) {
    // 本项目的实际流程是「先装后提交」（装机验证通过才提交），所以默认只警告；
    // 想强制"先提交再发布"就加 --require-clean。
    if (REQUIRE_CLEAN) fail('工作区有 ' + dirtyLines + ' 个未提交改动（--require-clean）');
    console.log('  ! 工作区有 ' + dirtyLines + ' 个未提交改动（先装后提交，允许；要强制请用 --require-clean）');
  }

  if (!NO_INSTALL) {
    if (!fs.existsSync(INSTALL_EXE)) fail('安装目录里找不到 worklife.exe：' + INSTALL_EXE + '（用 --install-dir 指定）');
    const conf = JSON.parse(fs.readFileSync(SIGNCONF, 'utf8'));
    const bt = conf && conf.bundle && conf.bundle.windows ? conf.bundle.windows : {};
    if (!bt.certificateThumbprint) fail('tauri.conf.json 里没有 bundle.windows.certificateThumbprint');
    const signtool = [
      'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\signtool.exe',
      'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.22621.0\\x64\\signtool.exe',
    ].find((p) => fs.existsSync(p));
    if (!signtool) fail('找不到 signtool.exe（Windows SDK）');
    return '版本 ' + v.pkg + ' · 安装目录 ' + INSTALL_DIR + ' · 证书 ' + bt.certificateThumbprint.slice(0, 8) + '…';
  }
  return '版本 ' + v.pkg + ' · 跳过安装（--no-install）';
}

// ---------- 5. 杀进程 ----------
function killApp() {
  const r = pwsh(
    "Get-Process worklife -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; " +
    "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $_.CommandLine -match 'com\\.xiren\\.worklife' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; 'ok'"
  );
  if (r.code !== 0) fail('杀进程失败：' + r.out);
  return '已停止 worklife 与它的 WebView2 子进程';
}

// ---------- 9. CDP 冒烟 ----------
// 冒烟判据（只依赖用户可观察的 DOM，不依赖 qa 专用注入；__api 只在 ?qa=1 时存在，不能当判据）：
//   · #ntTree 存在且侧栏项 ≥8（导航渲染了）
//   · #ntPage 内容 >200 字符（页面渲染了，不是白屏）
//   · #exitScreen 不可见（CSP/内联样式回归时它会全屏遮住，点击全吞——v89 真实事故）
const PROBE = `(function(){
  var tree=document.querySelector('#ntTree');
  var nav=document.querySelectorAll('#ntTree a.nav-link[data-page]').length;
  var page=document.querySelector('#ntPage');
  var exitEl=document.getElementById('exitScreen');
  var exitDisplay=exitEl?getComputedStyle(exitEl).display:'none';
  return JSON.stringify({tree:!!tree,nav:nav,bodyLen:page?page.innerHTML.length:0,exit:exitDisplay});
})()`;

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
async function smoke() {
  const env = Object.assign({}, process.env, {
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + PORT,
  });
  const child = spawn(INSTALL_EXE, [], { cwd: INSTALL_DIR, env, stdio: 'ignore', detached: false });
  try {
    let target = null;
    for (let i = 0; i < 40 && !target; i++) {
      await sleep(500);
      try {
        const list = await httpJson('http://127.0.0.1:' + PORT + '/json');
        target = list.find((x) => x.type === 'page') || null;
      } catch (e) { /* 还没起来 */ }
    }
    if (!target) fail('CDP 端口 ' + PORT + ' 在 20 秒内没有可调试页面（应用可能没起来）');
    if (typeof WebSocket === 'undefined') fail('当前 Node 没有全局 WebSocket，无法做冒烟（Node ≥ 22）');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP 连接失败')); });
    let v = null;
    // 首帧是异步的：轮询到判据满足或超时（最多 10 秒），避免"刚启动还没画完"被误判白屏
    for (let i = 0; i < 20; i++) {
      const reply = await new Promise((resolve, reject) => {
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) resolve(m); };
        ws.onerror = () => reject(new Error('CDP 收消息失败'));
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: PROBE, returnByValue: true } }));
      });
      const res0 = reply.result || {};
      if (res0.exceptionDetails) fail('页面脚本抛错：' + (res0.exceptionDetails.text || ''));
      v = JSON.parse(res0.result.value);
      if (v.tree && v.nav >= 8 && v.bodyLen > 200 && v.exit === 'none') break;
      await sleep(500);
    }
    ws.close();
    if (!v.tree) fail('#ntTree 不存在 —— 外壳没渲染');
    if (v.nav < 8) fail('侧栏只有 ' + v.nav + ' 项（预期 ≥8）—— 可能白屏或导航未渲染');
    if (v.bodyLen < 200) fail('页面内容只有 ' + v.bodyLen + ' 字符（预期 >200）—— 可能白屏');
    if (v.exit !== 'none') fail('退出遮罩可见（display=' + v.exit + '）—— 点击会被吞，典型的 CSP/内联样式回归');
    return '侧栏 ' + v.nav + ' 项 · 内容 ' + v.bodyLen + ' 字符 · 遮罩隐藏';
  } finally {
    try { child.kill(); } catch (e) { /* ignore */ }
    killApp();
  }
}

// ---------- 主流程 ----------
(async function main() {
  console.log('=== release.mjs ' + (DRY ? '(dry-run) ' : '') + '=== ' + new Date().toLocaleString());
  const okPre = step('0 预检', preflight);
  if (!okPre) { finish(1); return; }

  const plan = [
    ['1 构建', ['node', ['tools/build.mjs']]],
    ['2 制品校验', ['node', ['tools/build.mjs', '--check']]],
  ];
  if (!SKIP_GATE) plan.push(['3 门禁' + (FULL_GATE ? '（full）' : '（fast）'), ['node', ['tools/gate.mjs'].concat(FULL_GATE ? ['--full'] : [])]]);
  if (!NO_INSTALL) {
    plan.push(['4 打包', [NPX, ['--yes', '@tauri-apps/cli@2', 'build']]]);
    plan.push(['5 杀进程', null]);
    plan.push(['6 签名', null]);
    plan.push(['7 安装并比对', null]);
    plan.push(['8 验签', null]);
    plan.push(['9 冒烟', null]);
  }

  if (DRY) {
    console.log('计划（未执行）：');
    for (const [n, cmd] of plan) console.log('  · ' + n + (cmd ? '  $ ' + [cmd[0]].concat(cmd[1]).join(' ') : ''));
    finish(0);
    return;
  }

  if (!step('1 构建', () => { run('node', ['tools/build.mjs']); return '四份产物已生成'; })) return finish(1);
  if (!step('2 制品校验', () => { run('node', ['tools/build.mjs', '--check']); return '四份逐字节一致'; })) return finish(1);
  if (!SKIP_GATE) {
    const gateArgs = ['tools/gate.mjs'].concat(FULL_GATE ? ['--full'] : []);
    if (!step('3 门禁' + (FULL_GATE ? '（full）' : '（fast）'), () => { run('node', gateArgs); return FULL_GATE ? '全量门禁通过' : '快速门禁通过'; })) return finish(1);
  } else console.log('  - 3 门禁（--skip-gate 跳过）');

  if (NO_INSTALL) { finish(0); return; }

  if (!step('4 打包', () => {
    run(NPX, ['--yes', '@tauri-apps/cli@2', 'build'], { cwd: path.join(ROOT, 'native', 'windows', 'src-tauri') });
    if (!fs.existsSync(BUILD_EXE)) fail('打包完成但找不到 ' + BUILD_EXE);
    return 'worklife.exe ' + fs.statSync(BUILD_EXE).size + ' B（签名前）';
  })) return finish(1);

  if (!step('5 杀进程', killApp)) return finish(1);

  const conf = JSON.parse(fs.readFileSync(SIGNCONF, 'utf8'));
  const bw = conf.bundle.windows;
  const signtool = [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\signtool.exe',
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.22621.0\\x64\\signtool.exe',
  ].find((p) => fs.existsSync(p));

  if (!step('6 签名', () => {
    // 【v99.1】本机三个时间戳服务都不可达 → 自签名本地安装不需要时间戳；
    //   有 timestampUrl 才传 /tr，没有就纯离线签名（Authenticode 依旧 Valid）。
    const sig = ['sign', '/fd', 'SHA256', '/sha1', bw.certificateThumbprint];
    if (bw.timestampUrl) sig.push('/tr', bw.timestampUrl, '/td', 'SHA256');
    sig.push(BUILD_EXE);
    run(signtool, sig);
    const st = pwsh("(Get-AuthenticodeSignature '" + BUILD_EXE + "').Status");
    if (st.out !== 'Valid') fail('签名后状态是 ' + st.out + '（预期 Valid）');
    return 'AuthenticodeSignature = Valid';
  })) return finish(1);

  if (!step('7 安装并比对', () => {
    const before = sha256(BUILD_EXE);
    fs.copyFileSync(BUILD_EXE, INSTALL_EXE);
    const after = sha256(INSTALL_EXE);
    if (before !== after) fail('复制后哈希不一致：安装的 exe 与构建产物不同（可能被占用/写了一半）');
    return '已覆盖 ' + INSTALL_EXE + '（' + fs.statSync(INSTALL_EXE).size + ' B，sha256 ' + before.slice(0, 12) + '…）';
  })) return finish(1);

  if (!step('8 验签', () => {
    const st = pwsh("(Get-AuthenticodeSignature '" + INSTALL_EXE + "').Status");
    if (st.out !== 'Valid') fail('安装后的 exe 签名状态是 ' + st.out);
    return '安装后的 exe 签名 Valid';
  })) return finish(1);

  // 冒烟是异步的（要起进程 + 轮询 CDP），不能套同步 step()
  const s = Date.now();
  try {
    const note = await smoke();
    results.push({ name: '9 冒烟', ok: true, ms: Date.now() - s, note });
    console.log('  ✓ 9 冒烟  → ' + note);
  } catch (e) {
    results.push({ name: '9 冒烟', ok: false, ms: Date.now() - s, note: (e && e.message) || String(e) });
    console.log('  ✗ 9 冒烟  → ' + ((e && e.message) || e));
  }
  finish(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error('release.mjs 异常：' + (e && e.stack || e)); process.exit(1); });

function finish(code) {
  const ok = results.filter((r) => r.ok).length;
  const total = results.length;
  const sec = Math.round((Date.now() - t0) / 1000);
  console.log('=== 结果：' + ok + '/' + total + ' 步通过，用时 ' + sec + 's → ' + (code === 0 ? 'PASS' : 'FAIL') + ' ===');
  process.exit(code);
}
