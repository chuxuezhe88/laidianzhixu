#!/usr/bin/env node
/*
 * tools/vendor-sdk.mjs —— 云 SDK 本地化（下载 / 校验 / 记录）
 *
 * 背景：页面原来运行时从三个 CDN 拉 @tencent-ai/workbuddy-cloud-sdk@dev（未钉版本）。
 *   现在钉死版本、随包发布：vendor/workbuddy-cloud-sdk/<ver>/index.global.js。
 *
 * 用法：
 *   node tools/vendor-sdk.mjs                 # 校验现有文件（打印版本与 sha256，不联网）
 *   node tools/vendor-sdk.mjs 0.1.5           # 下载该版本并落盘（unpkg 优先，jsdelivr 兜底）
 *
 * 升级步骤（改版本号是**依赖升级**，不是普通改动）：
 *   1) node tools/vendor-sdk.mjs <新版本>
 *   2) 改 工作生活台.html 里 CLOUD_SDK_URL 的版本段
 *   3) node tools/build.mjs && node tools/gate.mjs
 *   4) 人工跑一次登录 → 推送 → 拉取（SDK 行为变了，静态断言看不出来）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const BASE = path.join(ROOT, 'vendor', 'workbuddy-cloud-sdk');

const want = process.argv[2] || '';
const html = fs.readFileSync(APP, 'utf8');
const m = html.match(/var CLOUD_SDK_URL='([^']+)';/);
if (!m) { console.error('✗ 页面里找不到 CLOUD_SDK_URL'); process.exit(1); }
const cur = (m[1].match(/workbuddy-cloud-sdk\/([^/'"]+)\//) || [])[1];
if (!cur) { console.error('✗ CLOUD_SDK_URL 不是 vendor 相对路径：' + m[1]); process.exit(1); }

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

if (!want) {
  const f = path.join(BASE, cur, 'index.global.js');
  if (!fs.existsSync(f)) { console.error('✗ 页面引用 ' + cur + '，但 ' + f + ' 不存在'); process.exit(1); }
  const buf = fs.readFileSync(f);
  console.log('版本: ' + cur);
  console.log('文件: ' + path.relative(ROOT, f) + '（' + (buf.length / 1024).toFixed(1) + ' KB）');
  console.log('sha256: ' + sha256(buf));
  const txt = path.join(BASE, cur, 'SHA256.txt');
  const recorded = fs.existsSync(txt) ? (fs.readFileSync(txt, 'utf8').match(/sha256:\s*([0-9a-f]{64})/) || [])[1] : null;
  if (recorded && recorded !== sha256(buf)) { console.error('✗ 与 SHA256.txt 记录不一致（文件被改过？）'); process.exit(1); }
  console.log('✓ 与 SHA256.txt 记录一致');
  process.exit(0);
}

const urls = [
  'https://unpkg.com/@tencent-ai/workbuddy-cloud-sdk@' + want + '/lib/index.global.js',
  'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@' + want + '/lib/index.global.js',
];

let buf = null, from = '';
for (const u of urls) {
  try {
    const r = await fetch(u);
    if (!r.ok) { console.log('  跳过 ' + u + '（HTTP ' + r.status + '）'); continue; }
    buf = Buffer.from(await r.arrayBuffer());
    from = u;
    break;
  } catch (e) { console.log('  失败 ' + u + '：' + e.message); }
}
if (!buf) { console.error('✗ 所有源都下载失败'); process.exit(1); }
if (!buf.toString('utf8').includes('WorkBuddyCloud')) {
  console.error('✗ 下载内容里没有 WorkBuddyCloud 全局（拿到的是错误页？）'); process.exit(1);
}

const dir = path.join(BASE, want);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'index.global.js'), buf);
const sha = sha256(buf);
fs.writeFileSync(path.join(dir, 'SHA256.txt'), [
  '版本: ' + want,
  '来源: ' + from,
  '用途: 云同步 SDK（登录 / 单文档 CAS / 拉取）。构建时由 tools/build.mjs 复制进四份制品目录。',
  '为什么落盘: 原来是运行时从三个 CDN 拉 @dev 通道（未钉版本）。现在钉版本 + 落盘 + 记 sha256。',
  '升级步骤: node tools/vendor-sdk.mjs <ver> → 改页面 CLOUD_SDK_URL → build → gate → 人工登录冒烟',
  'sha256: ' + sha,
].join('\n') + '\n', 'utf8');

console.log('✓ 已落盘 ' + path.relative(ROOT, path.join(dir, 'index.global.js')) + '（' + (buf.length / 1024).toFixed(1) + ' KB）');
console.log('  sha256: ' + sha);
if (want !== cur) console.log('  ⚠️ 页面当前引用的是 ' + cur + '：记得改 CLOUD_SDK_URL 再构建');
