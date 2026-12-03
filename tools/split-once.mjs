#!/usr/bin/env node
/*
 * tools/split-once.mjs —— 一次性把单文件页面拆成 src/ 分片（**必须逐字节可还原**）
 *
 * 为什么要拆：工作生活台.html 已经 10,256 行 / 642 KB，改一行要滚 1 万行；
 *   而"单文件分发"是产品红线（双击即用、手机壳只放一个 html）——所以拆的是**源码**，
 *   产物仍然是一个文件。
 *
 * 安全策略（本脚本的全部意义所在）：
 *   1. 只做**切片**，不改任何字符：每片都是原文的一个区间，构建时按 manifest 顺序拼接。
 *   2. 写完立刻在内存里拼回去，与原始字节逐字节比对；不一致就**不落盘**并报错退出。
 *   3. 切点只取两类稳定边界：`<style>` / `<script>` 标签，以及 JS/CSS 里的 `// ====`、`/* ====` 分节注释。
 *
 * 用法：
 *   node tools/split-once.mjs --dry     只打印切点与分片大小
 *   node tools/split-once.mjs           生成 src/ 与 src/manifest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const SRC = path.join(ROOT, 'src');
const DRY = process.argv.includes('--dry');

const text = fs.readFileSync(APP, 'utf8');
const N = text.length;

/** 在 [from, to) 内按行首 `// ====` / `/* ====` 找分节边界，返回偏移数组 */
function sectionBounds(from, to, linePrefixes) {
  const out = [];
  let i = from;
  while (i < to) {
    const nl = text.indexOf('\n', i);
    const end = nl < 0 ? to : nl;
    const line = text.slice(i, end);
    if (linePrefixes.some((p) => line.startsWith(p)) && i > from) out.push(i);
    i = end + 1;
  }
  return out;
}

/** 在大块内部继续按「顶层声明 / 分节注释」的行首切，保证每片不超过 maxBytes */
function splitBig(from, to, maxBytes) {
  const cuts = [from];
  let last = from;
  let i = from;
  while (i < to) {
    const nl = text.indexOf('\n', i);
    const end = nl < 0 ? to : nl;
    const line = text.slice(i, end);
    const isTop = /^(function [A-Za-z_$]|var [A-Za-z_$]|\/\/ ={3,})/.test(line);
    if (isTop && i > last && i - last > maxBytes * 0.55) { cuts.push(i); last = i; }
    i = end + 1;
  }
  if (to > last) cuts.push(to);
  else cuts[cuts.length - 1] = to;
  return cuts;
}

/** 从切片里取一个可读短名：优先首个顶层函数/变量名，其次首行注释（都取不到就 part） */
function slugOf(slice, fallback) {
  const decl = slice.match(/^(?:function|var)\s+([A-Za-z_$][\w$]*)/m) || slice.match(/^\s{0,2}(?:function|var)\s+([A-Za-z_$][\w$]*)/m);
  if (decl) return decl[1].slice(0, 24);
  const cmt = slice.match(/^(?:\/\/|\/\*)\s*([^\n*]{2,40})/m);
  if (cmt) {
    const s = cmt[1].replace(/[^\w\u4e00-\u9fa5-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18);
    if (s) return s;
  }
  return fallback;
}

// ---------- 结构切点 ----------
const iStyleTag = text.indexOf('<style>');
const iStyleEnd = text.indexOf('</style>');
const iBootScript = text.indexOf('<script>try{');
const iBootEnd = text.indexOf('</script>', iBootScript);
const iMainScript = text.indexOf('<script>', iBootEnd + 9);
const iMainEnd = text.indexOf('</script>', iMainScript);
if ([iStyleTag, iStyleEnd, iBootScript, iBootEnd, iMainScript, iMainEnd].some((x) => x < 0)) {
  console.error('✗ 结构切点定位失败（页面结构变了？）');
  process.exit(1);
}
const OPEN = '<style>'.length;
const SCR_OPEN = '<script>'.length;

// ---------- 分片规划（顺序即 manifest 顺序，拼接 == 原文） ----------
const parts = [];
function add(name, start, end) {
  parts.push({ name, start, end });
}

// ① 头部：doctype → <style>
add('src/shell/01-head.html', 0, iStyleTag + OPEN);

// ② CSS：按 `/* ====` 分节
const cssFrom = iStyleTag + OPEN;
const cssTo = iStyleEnd;
const cssCuts = [cssFrom].concat(sectionBounds(cssFrom, cssTo, ['/* ===='])).concat([cssTo]);
for (let k = 0; k < cssCuts.length - 1; k++) {
  add('src/styles/' + String(k + 1).padStart(2, '0') + '-style.css', cssCuts[k], cssCuts[k + 1]);
}

// ③ </style> → 首帧脚本 <script>
add('src/shell/02-body.html', cssTo, iBootScript + SCR_OPEN);

// ④ 首帧主题脚本
add('src/app/00-first-frame.js', iBootScript + SCR_OPEN, iBootEnd);

// ⑤ 首帧脚本 </script> → 主脚本 <script>
add('src/shell/03-body-tail.html', iBootEnd, iMainScript + SCR_OPEN);

// ⑥ 主脚本：按 `// ====` 分节；超过 24 KB 的大节再按顶层声明细分
const mainFrom = iMainScript + SCR_OPEN;
const mainTo = iMainEnd;
const secCuts = [mainFrom].concat(sectionBounds(mainFrom, mainTo, ['// ===='])).concat([mainTo]);
const mainCuts = [];
for (let k = 0; k < secCuts.length - 1; k++) {
  const a = secCuts[k], b = secCuts[k + 1];
  if (b - a > 24 * 1024) {
    const sub = splitBig(a, b, 24 * 1024);
    for (let j = 0; j < sub.length - 1; j++) mainCuts.push(sub[j]);
  } else mainCuts.push(a);
}
mainCuts.push(mainTo);
for (let k = 0; k < mainCuts.length - 1; k++) {
  const slice = text.slice(mainCuts[k], mainCuts[k + 1]);
  const name = 'src/app/' + String(10 + k).padStart(2, '0') + '-' + slugOf(slice, 'part') + '.js';
  add(name, mainCuts[k], mainCuts[k + 1]);
}

// ⑦ 尾：主脚本 </script> → 文件结束
add('src/shell/04-tail.html', iMainEnd, N);

// ---------- 自检：切点必须连续且覆盖全文 ----------
let cursor = 0;
for (const p of parts) {
  if (p.start !== cursor) {
    console.error('✗ 分片不连续：' + p.name + ' 期望起点 ' + cursor + '，实际 ' + p.start);
    process.exit(1);
  }
  if (p.end < p.start) { console.error('✗ 分片区间非法：' + p.name); process.exit(1); }
  cursor = p.end;
}
if (cursor !== N) { console.error('✗ 分片未覆盖全文：到 ' + cursor + ' / ' + N); process.exit(1); }

const rebuilt = parts.map((p) => text.slice(p.start, p.end)).join('');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
if (sha(Buffer.from(rebuilt, 'utf8')) !== sha(Buffer.from(text, 'utf8'))) {
  console.error('✗ 拼接结果与原文不一致 —— 拒绝落盘');
  process.exit(1);
}

console.log('分片 ' + parts.length + ' 个，合计 ' + (N / 1024).toFixed(1) + ' KB（拼接后与原文逐字节相同 ✓）');
for (const p of parts) {
  const len = p.end - p.start;
  console.log('  ' + p.name.replace(/\//g, '\\').padEnd(34) + String(len).padStart(7) + ' 字节');
}

if (DRY) { console.log('\n（--dry：未写文件）'); process.exit(0); }

// ---------- 落盘 ----------
fs.rmSync(SRC, { recursive: true, force: true });
for (const p of parts) {
  const abs = path.join(ROOT, p.name);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text.slice(p.start, p.end), 'utf8');
}
fs.writeFileSync(path.join(SRC, 'manifest.json'), JSON.stringify({
  _comment: '构建顺序即数组顺序；tools/build.mjs 按此拼接出单文件页面。不要在片内加"文件头注释"——会破坏可还原性。',
  _baseline_sha256: sha(Buffer.from(text, 'utf8')),
  files: parts.map((p) => p.name),
}, null, 2) + '\n', 'utf8');

// ---------- 落盘后再读回校验（防止编码/BOM 破坏） ----------
const back = fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8');
const listed = JSON.parse(back).files;
const re = listed.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('');
if (re !== text) { console.error('✗ 读回拼接与原文不一致（编码问题？）'); process.exit(1); }
console.log('\n✓ 已写入 src/（' + listed.length + ' 片）· 读回校验通过');
console.log('  下一步：node tools/build.mjs --check（应从 src/ 重组并产出相同 md5）');
