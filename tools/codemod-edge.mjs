#!/usr/bin/env node
/*
 * tools/codemod-edge.mjs —— 一次性 codemod：把 59 个套件里写死的浏览器路径换成统一探测
 *
 *   改前：const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
 *   改后：const EDGE=require('./lib/edge');
 *
 * 为什么要做：写死路径 = 换机器/上 CI 全军覆没，而且报错长得像"套件红了"，
 *   实际一行断言都没跑（评估报告 S2 里的「假绿/假红」问题）。
 *
 * 用法：node tools/codemod-edge.mjs [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA = path.resolve(__dirname, '..', '_qa');
const DRY = process.argv.includes('--dry');

// 只改顶层 _qa/*.js；_qa/_legacy 与 _qa/_base 是归档，不动
const files = fs.readdirSync(QA).filter((f) => /\.js$/.test(f));

const RE = /^([ \t]*)(?:const|let|var)\s+EDGE\s*=\s*(['"])[^'"\n]*msedge\.exe\2\s*;?[^\n]*$/m;

let changed = 0;
const leftovers = [];

for (const f of files) {
  const p = path.join(QA, f);
  const src = fs.readFileSync(p, 'utf8');
  if (!RE.test(src)) {
    if (/msedge\.exe|EDGE\s*=/.test(src)) leftovers.push(f);
    continue;
  }
  const out = src.replace(RE, "$1const EDGE=require('./lib/edge');");
  if (!DRY) fs.writeFileSync(p, out, 'utf8');
  changed++;
}

console.log((DRY ? '[dry] ' : '') + '已改写 ' + changed + ' 个套件为 require(\'./lib/edge\')');
if (leftovers.length) {
  console.log('\n⚠️ 以下文件提到 EDGE / msedge 但未匹配（人工确认）：');
  leftovers.forEach((f) => console.log('  ' + f));
} else {
  console.log('✓ 没有残留的写死路径');
}
