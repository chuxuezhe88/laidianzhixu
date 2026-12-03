#!/usr/bin/env node
// tools/check-src.mjs —— 源码片单的完整性守卫（docs/architecture.md §2 / 欠账 #6 落地）
//
// 为什么需要它：build.mjs 只做「按片单纯拼接」，片单本身坏了它不一定报错——
//   · 同一条目写两遍 → 内容被拼两次，函数重复定义，后者静默覆盖前者（§2.3 禁令 1）
//   · 文件被改名但片单没改 → 拼接时 ENOENT，报错信息不指向根因
//   · 新增了文件忘了登记 → 文件静静躺着，永远不进产物
//   · 编号顺序错乱 → 片单顺序即依赖顺序，错位会造成「声明后使用」的隐式依赖
//   · 外壳标签不配平 → 整页结构与样式塌陷，但测试可能仍然"绿"（只在某些页面）
//
// 检查项（全部只读，退出码 0/1）：
//   ① 片单可解析、条目非空
//   ② 每条都存在于磁盘
//   ③ 无重复条目
//   ④ 无孤儿：src/ 下的 .js/.css/.html 都在片单里
//   ⑤ 同目录内数字前缀（NN-）按片单顺序严格递增
//   ⑥ app 片拼接后是合法 JS（new Function 解析）
//   ⑦ 产物级外壳标签配平（剥掉 <script>/<style>/注释 后统计结构标签）
//   ⑧ CSS 片拼接后花括号配平（剥掉注释）
//
// 用法：node tools/check-src.mjs [--quiet]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUIET = process.argv.includes('--quiet');

const manifestPath = path.join(ROOT, 'src', 'manifest.json');
const fail = [];
const ok = [];

function read(p) { return fs.readFileSync(p, 'utf8') }
function norm(p) { return p.replace(/\\/g, '/') }

// ---------- ① 片单 ----------
let files = [];
try {
  const man = JSON.parse(read(manifestPath));
  files = Array.isArray(man.files) ? man.files : [];
  if (!files.length) fail.push('片单为空：src/manifest.json 的 files 数组没有条目');
  else ok.push('片单可解析：' + files.length + ' 条');
} catch (e) {
  console.error('✗ 片单无法解析：' + e.message);
  process.exit(1);
}

// ---------- ② 存在 ----------
const missing = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length) fail.push('片单里有 ' + missing.length + ' 条文件不存在：' + missing.slice(0, 6).join('、'));
else ok.push('全部条目都存在');

// ---------- ③ 重复 ----------
const seen = new Map();
const dup = [];
for (const f of files) {
  const k = norm(f);
  if (seen.has(k)) dup.push(k);
  seen.set(k, 1);
}
if (dup.length) fail.push('片单里有重复条目（会被拼接两次）：' + [...new Set(dup)].slice(0, 6).join('、'));
else ok.push('无重复条目');

// ---------- ④ 孤儿 ----------
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const q = path.join(dir, e.name);
    if (e.isDirectory()) walk(q, out);
    else if (/\.(js|css|html)$/.test(e.name)) out.push(norm(path.relative(ROOT, q)));
  }
  return out;
}
const onDisk = fs.existsSync(path.join(ROOT, 'src')) ? walk(path.join(ROOT, 'src')) : [];
const listed = new Set(files.map(norm));
const orphans = onDisk.filter((f) => !listed.has(f));
if (orphans.length) fail.push('src/ 下有 ' + orphans.length + ' 个文件不在片单里（永远不进产物）：' + orphans.slice(0, 6).join('、'));
else ok.push('无孤儿文件（src/ 共 ' + onDisk.length + ' 个）');

// ---------- ⑤ 数字前缀单调 ----------
const seqByDir = new Map();
const orderBad = [];
for (const f of files) {
  const base = path.basename(f);
  const m = base.match(/^(\d+)-/);
  if (!m) continue;
  const dir = norm(path.dirname(f));
  const n = Number(m[1]);
  if (!seqByDir.has(dir)) seqByDir.set(dir, []);
  const arr = seqByDir.get(dir);
  if (arr.length && n <= arr[arr.length - 1].n) {
    orderBad.push(dir + '：' + arr[arr.length - 1].base + ' → ' + base);
  }
  arr.push({ n, base });
}
if (orderBad.length) fail.push('数字前缀未按片单顺序递增（顺序即依赖顺序）：' + orderBad.slice(0, 5).join(' ; '));
else ok.push('同目录数字前缀单调递增');

// ---------- ⑥ app JS 语法 ----------
const appFiles = files.filter((f) => norm(f).startsWith('src/app/'));
if (appFiles.length) {
  const js = appFiles.map((f) => read(path.join(ROOT, f))).join('\n');
  try {
    new Function(js);
    ok.push('app 片拼接后语法合法（' + appFiles.length + ' 片 / ' + Math.round(js.length / 1024) + ' KB）');
  } catch (e) {
    fail.push('app 片拼接后语法错误：' + e.message);
  }
}

// ---------- ⑦ 外壳标签配平 ----------
const TAGS = ['div', 'section', 'main', 'aside', 'nav', 'header', 'footer', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'form'];
const full = files.map((f) => read(path.join(ROOT, f))).join('\n');
const stripped = full
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[\s\S]*?<\/script>/gi, '')
  .replace(/<style\b[\s\S]*?<\/style>/gi, '');
const tagBad = [];
for (const tag of TAGS) {
  const open = (stripped.match(new RegExp('<' + tag + '(?=[\\s>])', 'gi')) || []).length;
  const close = (stripped.match(new RegExp('</' + tag + '\\s*>', 'gi')) || []).length;
  if (open !== close) tagBad.push(tag + ' 开 ' + open + ' / 闭 ' + close);
}
if (tagBad.length) fail.push('外壳结构标签不配平：' + tagBad.join('、'));
else ok.push('外壳结构标签配平（' + TAGS.length + ' 类标签）');

// ---------- ⑧ CSS 括号 ----------
const cssFiles = files.filter((f) => norm(f).endsWith('.css'));
if (cssFiles.length) {
  let open = 0, close = 0;
  for (const f of cssFiles) {
    const s = read(path.join(ROOT, f)).replace(/\/\*[\s\S]*?\*\//g, '');
    open += (s.match(/{/g) || []).length;
    close += (s.match(/}/g) || []).length;
  }
  if (open !== close) fail.push('CSS 花括号不配平：{ ' + open + ' / } ' + close);
  else ok.push('CSS 花括号配平（' + cssFiles.length + ' 片 / ' + open + ' 组）');
}

// ---------- ⑨ 顶层函数唯一性 ----------
// 为什么：全局只有一个 IIFE，同名函数后者静默覆盖前者（§2.3 禁令 1）。
//   这里只查 `^function name(` 形式（本项目所有顶层函数都顶格声明）；注释先剥掉，避免注释里提到函数名被误算。
const funcOwner = new Map();
const funcDup = [];
for (const f of appFiles) {
  const src = read(path.join(ROOT, f))
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) {
    const name = m[1];
    if (funcOwner.has(name)) funcDup.push(name + '（' + path.basename(funcOwner.get(name)) + ' / ' + path.basename(f) + '）');
    else funcOwner.set(name, f);
  }
}
if (funcDup.length) fail.push('同名函数被定义多次（后者静默覆盖前者）：' + funcDup.slice(0, 6).join('、'));
else ok.push('顶层函数唯一（' + funcOwner.size + ' 个）');

// ---------- ⑩ 死函数 + 切片索引 ----------
// 为什么：604 个顶层函数共享一个 IIFE，删功能时最容易留下"没人调用的函数"——
//   它不报错、不进产物差异、也没人会再想起来（v93.1 清过一批日历死代码就是这个原因）。
// 口径：全仓引用数（src/ + _qa/ + tools/ + test/，先剥注释）≤ 1 = 只有定义没有使用。
//   函数名可能含 `$`（$ / $$），所以用 lookaround 而不是 \b。
// 产物：_qa/out/slice-index.json（函数 → 所在片），供"谁拥有这个函数"查询。
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
function stripCommentsForCount(p, s) {
  if (/\.(js|mjs)$/.test(p)) return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  if (p.endsWith('.css')) return s.replace(/\/\*[\s\S]*?\*\//g, '');
  if (p.endsWith('.html')) return s.replace(/<!--[\s\S]*?-->/g, '');
  return s;
}
function collectCorpus() {
  const out = [];
  for (const dir of ['src', '_qa', 'tools', 'test']) {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) continue;
    const walk = (p) => {
      for (const e of fs.readdirSync(p, { withFileTypes: true })) {
        const q = path.join(p, e.name);
        if (e.isDirectory()) walk(q);
        else if (/\.(js|mjs|html|css)$/.test(e.name)) out.push(stripCommentsForCount(q, read(q)));
      }
    };
    walk(abs);
  }
  return out.join('\n');
}
const corpus = collectCorpus();
const deadFns = [];
const index = {};
for (const [name, owner] of funcOwner) {
  const re = new RegExp('(?<![\\w$])' + escRe(name) + '(?![\\w$])', 'g');
  const n = (corpus.match(re) || []).length;
  (index[path.basename(owner, '.js')] = index[path.basename(owner, '.js')] || []).push(name);
  if (n <= 1) deadFns.push(name + '（' + path.basename(owner) + '）');
}
if (deadFns.length) fail.push('疑似死函数（全仓只有定义、没有任何引用）：' + deadFns.slice(0, 6).join('、'));
else ok.push('无死函数（' + funcOwner.size + ' 个顶层函数都有引用）');
try {
  const outDir = path.join(ROOT, '_qa', 'out');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'slice-index.json'), JSON.stringify(index, null, 1), 'utf8');
} catch (e) {
  fail.push('切片索引写入失败：' + e.message);
}

// ---------- 输出 ----------
if (!QUIET) for (const m of ok) console.log('  ✓ ' + m);
for (const m of fail) console.log('  ✗ ' + m);
console.log('===== check-src: ' + ok.length + ' 通过 / ' + fail.length + ' 失败 =====');
process.exit(fail.length ? 1 : 0);
