#!/usr/bin/env node
/*
 * tools/build.mjs —— 唯一制品入口：一份源码 → 四份逐字节相同的制品
 *
 * 为什么会有它：同一份页面曾以**三个不同版本**同时存在（根 v87 / 移动两端 v85 / release v83），
 *   「手机上跑的是哪一版」只能靠人工 md5 猜。本脚本把「版本注入 + 同步 + 校验」变成一条命令。
 *
 * 四份制品（顺序固定）：
 *   ① 工作生活台.html                                  ← 根（双击即用 / QA 全部套件读它）
 *   ② native/windows/dist/index.html                   ← Tauri frontendDist
 *   ③ native/android/app/src/main/assets/index.html     ← Android WebViewAssetLoader
 *   ④ native/harmony/entry/src/main/resources/rawfile/index.html  ← Harmony Web 组件
 *
 * 用法：
 *   node tools/build.mjs            注入版本 + 写四份 + 打印校验表
 *   node tools/build.mjs --check    只校验（不一致 → exit 1），用于提交前 / CI
 *
 * 版本唯一源：package.json.version（0.87.0 → APP_VERSION='v87'）
 * 纪律：只替换 `var APP_VERSION='vNN';` 一处字面量，不改行尾、不重排、不动其余字节。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CHECK_ONLY = process.argv.includes('--check');

const SRC = '工作生活台.html';
const ARTIFACTS = [
  { role: '根（源码 + 交付）', file: SRC },
  { role: 'Windows dist', file: 'native/windows/dist/index.html' },
  { role: 'Android assets', file: 'native/android/app/src/main/assets/index.html' },
  { role: 'Harmony rawfile', file: 'native/harmony/entry/src/main/resources/rawfile/index.html' },
];

const APP_VERSION_RE = /var APP_VERSION='v\d+';/;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const major = String(pkg.version).split('.')[0] || '0';
const APP_VERSION = 'v' + Number(major);          // 0.87.0 → v87

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
const kb = (buf) => (buf.length / 1024).toFixed(1) + ' KB';

function read(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return { abs, missing: true };
  return { abs, buf: fs.readFileSync(abs) };
}

// ---------- 1. 读源并注入版本 ----------
// 【D · 2026-11-18】源码已从单文件拆到 src/（98 片，见 src/manifest.json），
//   构建时按 manifest 顺序**纯拼接**还原成一份 HTML —— 不转译、不压缩、不加文件头，
//   所以「拆分是否无损」可以用 md5 一句话回答。src/ 不存在时回落到根文件（兼容旧检出）。
const SRC_MANIFEST = path.join(ROOT, 'src', 'manifest.json');
let srcBuf, srcFrom;
if (fs.existsSync(SRC_MANIFEST)) {
  const man = JSON.parse(fs.readFileSync(SRC_MANIFEST, 'utf8'));
  srcBuf = Buffer.concat(man.files.map((f) => fs.readFileSync(path.join(ROOT, f))));
  srcFrom = 'src/ 的 ' + man.files.length + ' 片';
} else {
  const r = read(SRC);
  if (r.missing) { console.error('✗ 既没有 src/manifest.json，也没有 ' + SRC); process.exit(1); }
  srcBuf = r.buf;
  srcFrom = '单文件 ' + SRC;
}
const srcText = srcBuf.toString('utf8');
if (!APP_VERSION_RE.test(srcText)) {
  console.error('✗ 源里找不到 `var APP_VERSION=\'vNN\';` —— 拒绝写入（防止写错文件）');
  process.exit(1);
}
const found = srcText.match(APP_VERSION_RE)[0];
const built = Buffer.from(srcText.replace(APP_VERSION_RE, "var APP_VERSION='" + APP_VERSION + "';"), 'utf8');
const builtMd5 = md5(built);
const versionChanged = found !== "var APP_VERSION='" + APP_VERSION + "';";

// ---------- 2. --check：只校验 ----------
if (CHECK_ONLY) {
  let bad = 0;
  const rows = [];
  for (const a of ARTIFACTS) {
    const r = read(a.file);
    if (r.missing) { rows.push([a.role, a.file, '—', '缺失', '✗']); bad++; continue; }
    const isSame = md5(r.buf) === builtMd5;
    const ver = (r.buf.toString('utf8').match(APP_VERSION_RE) || [''])[0];
    rows.push([a.role, a.file, kb(r.buf), md5(r.buf).slice(0, 10) + ' ' + ver, isSame ? '✓' : '✗']);
    if (!isSame) bad++;
  }
  printTable(rows);
  if (versionChanged) {
    console.log('\n✗ 源文件版本与 package.json 不一致：源里是 ' + found + '，应为 var APP_VERSION=\'' + APP_VERSION + '\';');
    bad++;
  }
  // 云 SDK 副本也要一起校验（否则 --check 绿了、桌面端仍可能缺文件）
  const sdkM = sdkVersionOf(built);
  if (sdkM) {
    const srcBuf = fs.readFileSync(path.join(ROOT, 'vendor', 'workbuddy-cloud-sdk', sdkM[1], 'index.global.js'));
    const missing = [];
    for (const a of ARTIFACTS) {
      if (a.file === SRC) continue;
      const p = path.join(ROOT, path.dirname(a.file), 'vendor', 'workbuddy-cloud-sdk', sdkM[1], 'index.global.js');
      if (!fs.existsSync(p) || !filesEqual(srcBuf, fs.readFileSync(p))) missing.push(a.role);
    }
    if (missing.length) { console.log('\n✗ 云 SDK 副本缺失/不一致：' + missing.join('、')); bad++; }
    else console.log('✓ 云 SDK ' + sdkM[1] + ' 三份副本一致');
  }
  // 【v106.2】Tauri 版本：gen 必须等于 package.json（exe 属性/安装包名都吃它）
  const tauriDir = path.join(ROOT, 'native', 'windows', 'src-tauri');
  const tauriGen = path.join(tauriDir, 'tauri.conf.json');
  const tauriTpl = path.join(tauriDir, 'tauri.conf.template.json');
  if (fs.existsSync(tauriGen)) {
    let tv = null;
    try { tv = JSON.parse(fs.readFileSync(tauriGen, 'utf8')).version; } catch (e) { tv = null; }
    if (tv !== pkg.version) {
      console.log('\n✗ tauri.conf.json 版本 ' + tv + ' ≠ package.json ' + pkg.version + '（跑 node tools/build.mjs 重生成）');
      bad++;
    } else {
      console.log('✓ tauri 版本 = ' + pkg.version);
    }
  } else {
    console.log('⚠️ 缺少 tauri.conf.json，跳过 Tauri 版本校验');
  }
  if (fs.existsSync(tauriTpl) && fs.readFileSync(tauriTpl, 'utf8').indexOf('"__VERSION__"') < 0) {
    console.log('\n✗ tauri.conf.template.json 缺少 "__VERSION__" 占位符');
    bad++;
  }
  if (bad) {
    console.log('\n✗ 制品不同步（' + bad + ' 项）：跑 `node tools/build.mjs` 重建');
    process.exit(1);
  }
  console.log('\n✓ 四份制品逐字节相同，版本 = ' + APP_VERSION);
  process.exit(0);
}

// ---------- 3. 构建：写四份 ----------
if (versionChanged) console.log('版本注入：' + found + ' → var APP_VERSION=\'' + APP_VERSION + '\';');
const rows = [];
for (const a of ARTIFACTS) {
  const abs = path.join(ROOT, a.file);
  const before = fs.existsSync(abs) ? fs.readFileSync(abs) : null;
  const changed = !before || md5(before) !== builtMd5;
  if (changed) {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, built);
  }
  rows.push([a.role, a.file, kb(built), md5(built).slice(0, 10), changed ? '写入' : '未变']);
}
printTable(rows);

// ---------- 4. 自检：四份必须逐字节相同 ----------
const hashes = new Set(ARTIFACTS.map((a) => md5(fs.readFileSync(path.join(ROOT, a.file)))));
if (hashes.size !== 1) {
  console.error('\n✗ 写入后校验失败：四份制品 md5 不一致');
  process.exit(1);
}

// ---------- 5. 云 SDK 随包复制（C1） ----------
// 页面用相对路径引用 vendor/workbuddy-cloud-sdk/<ver>/index.global.js：
//   根目录天然就有（仓库里的 vendor/），另外三份制品各复制一份 → 四条路径都自包含。
const sdkVerMatch = sdkVersionOf(built);
const sdkVersion = sdkVerMatch ? sdkVerMatch[1] : null;
const sdkDir = sdkVersion ? path.join('vendor', 'workbuddy-cloud-sdk', sdkVersion) : null;
if (sdkDir && !fs.existsSync(path.join(ROOT, sdkDir, 'index.global.js'))) {
  console.error('✗ 页面引用了 ' + sdkDir + '，但该目录里没有 index.global.js');
  process.exit(1);
}
const sdkRows = [];
if (sdkDir) {
  const srcBuf = fs.readFileSync(path.join(ROOT, sdkDir, 'index.global.js'));
  for (const a of ARTIFACTS) {
    if (a.file === SRC) continue;                       // 根目录已有，不需要自我复制
    const dstDir = path.join(ROOT, path.dirname(a.file), sdkDir);
    fs.mkdirSync(dstDir, { recursive: true });
    const dst = path.join(dstDir, 'index.global.js');
    const same = fs.existsSync(dst) && filesEqual(srcBuf, fs.readFileSync(dst));
    if (!same) fs.writeFileSync(dst, srcBuf);
    sdkRows.push([path.relative(ROOT, path.dirname(a.file)), sdkVersion, (srcBuf.length / 1024).toFixed(1) + ' KB', same ? '一致' : '复制']);
  }
  printTable([['制品目录', 'SDK 版本', '体积', '状态']].concat(sdkRows));
}

fs.writeFileSync(path.join(ROOT, 'SHA256SUMS'),
  ARTIFACTS.map((a) => sha(fs.readFileSync(path.join(ROOT, a.file))) + '  ' + a.file).join('\n') + '\n');
console.log('\n✓ 四份制品逐字节相同（sha256 ' + sha(built).slice(0, 16) + '…）· 版本 ' + APP_VERSION);
console.log('  SHA256SUMS 已更新（' + ARTIFACTS.length + ' 条）' + (sdkVersion ? ' · 云 SDK ' + sdkVersion + ' 已随包' : ''));

// ---------- 6. Tauri CSP（C2） ----------
// 页面 UI 全部由 innerHTML 拼接生成，CSP 是最后一道网；csp=null 等于没有网。
// 内联脚本必须按 sha256 放行（首帧主题脚本 + 主脚本），哈希每次重算 → 不可能过期。
// 模板 → 生成物；生成物进仓库（Tauri 只认 tauri.conf.json）。
const TAURI_DIR = path.join('native', 'windows', 'src-tauri');
const tplPath = path.join(ROOT, TAURI_DIR, 'tauri.conf.template.json');
const genPath = path.join(ROOT, TAURI_DIR, 'tauri.conf.json');
const inlineHashes = [];
{
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let mm;
  const html = built.toString('utf8');
  while ((mm = re.exec(html))) {
    inlineHashes.push("'sha256-" + crypto.createHash('sha256').update(mm[1], 'utf8').digest('base64') + "'");
  }
}
const CSP = [
  "default-src 'self'",
  'script-src ' + ["'self'"].concat(inlineHashes).join(' '),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  // 【v90·2026-11-22 真机抓到】Tauri 的 invoke 走 IPC 私有源，**必须在 connect-src 里放行**，
  //   否则 doc_info / doc_read / doc_write 全被 CSP 拦掉 —— 表现是「页面能开、点什么都没反应」，
  //   控制台里只有一行 `Connecting to 'http://ipc.localhost/doc_info' violates ... connect-src`。
  //   Windows 用 http://ipc.localhost，Linux/macOS 用 ipc://localhost，两个都放。
  "connect-src 'self' ipc://localhost http://ipc.localhost https://www.workbuddy.cn https://api.github.com https://raw.githubusercontent.com https://github.com",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

if (fs.existsSync(tplPath)) {
  const next = fs.readFileSync(tplPath, 'utf8')
    .replace('"__CSP__"', JSON.stringify(CSP))
    .replace('"__VERSION__"', JSON.stringify(String(pkg.version)));   // 【v106.2】exe 属性/安装包名都吃这个版本
  const prev = fs.existsSync(genPath) ? fs.readFileSync(genPath, 'utf8') : '';
  if (prev !== next) {
    fs.writeFileSync(genPath, next, 'utf8');
    console.log('✓ tauri.conf.json 已重生成：CSP 放行 ' + inlineHashes.length + ' 段内联脚本（sha256）· 版本 ' + pkg.version);
  } else {
    console.log('✓ tauri.conf.json 未变：CSP 与当前内联脚本哈希一致（' + inlineHashes.length + ' 段）');
  }
} else {
  console.log('⚠️ 未找到 tauri.conf.template.json，跳过 CSP 生成');
}
// 【v106.2】生成后自检：版本必须等于 package.json，否则 exe 属性/安装包名会静默停在旧值
if (fs.existsSync(genPath)) {
  let genVer = null;
  try { genVer = JSON.parse(fs.readFileSync(genPath, 'utf8')).version; } catch (e) { genVer = null; }
  if (genVer !== pkg.version) {
    console.error('✗ tauri.conf.json 版本注入失败：' + genVer + ' ≠ package.json ' + pkg.version);
    process.exit(1);
  }
}

function sdkVersionOf(buf) {
  // 只认 CLOUD_SDK_URL 这一行的字面量（注释里也会出现同名路径，宽松匹配会抓错）
  const m = buf.toString('utf8').match(/var CLOUD_SDK_URL='([^']+)';/);
  if (!m) return null;
  const v = m[1].match(/workbuddy-cloud-sdk\/([^/'"]+)\//);
  return v ? [null, v[1]] : null;
}
function filesEqual(a, b) {
  return a.length === b.length && a.equals ? a.equals(b) : Buffer.compare(a, b) === 0;
}


function printTable(rows) {
  const head = ['角色', '路径', '体积', 'md5 / 版本', '状态'];
  const all = [head].concat(rows);
  const w = [0, 1, 2, 3, 4].map((i) => Math.max(...all.map((r) => strw(r[i]))));
  const line = (r) => r.map((c, i) => pad(c, w[i])).join('  ');
  console.log('');
  console.log(line(head));
  console.log(w.map((n) => '─'.repeat(n)).join('  '));
  rows.forEach((r) => console.log(line(r)));
}
function strw(s) { // 中文按 2 列宽显示
  s = String(s == null ? '' : s);
  let n = 0;
  for (const ch of s) n += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1;
  return n;
}
function pad(s, width) { s = String(s == null ? '' : s); return s + ' '.repeat(Math.max(0, width - strw(s))); }
