#!/usr/bin/env node
/*
 * tools/classify-assertions.mjs —— 给 _qa/data.js 的断言标层（形态 / 行为）
 *
 * 背景：data.js 有 1700+ 条断言，其中 must()/mustNot()/mustInDs()/mustNotInDs()
 *   的**定义**就是"对着源码文本做正则"（must = ok(name, re.test(s))）。
 *   它们防的是"结构被误改"，代价是"行为不变的重构也会红"——重构被测试锁死（评估报告 S2）。
 *
 * 本工具的判定口径故意**简单且可解释**（不做源码语义推断，那种启发式会误判）：
 *   · 形态（struct）  = 调用名是 must / mustNot / mustInDs / mustNotInDs
 *   · 行为（behavior）= ok(...)，即由断言自己算条件（读 DOM、读运行时、读 package.json…）
 *   已知取舍：少数 ok() 里也拿 s 做正则（本工具会单独列出来提醒，但**仍归行为**）。
 *
 * 产物 _qa/tiers.json 由 _qa/data.js 读取：QA_TIER=behavior 时跳过 struct 类。
 * 纪律：提交前与 CI 一律跑全量（QA_TIER=all）；behavior 只用于重构窗口里的本地快跑。
 *
 * 用法：node tools/classify-assertions.mjs [--write] [--show]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, '_qa', 'data.js');
const TIERS = path.join(ROOT, '_qa', 'tiers.json');
const WRITE = process.argv.includes('--write');
const SHOW = process.argv.includes('--show');

const src = fs.readFileSync(DATA, 'utf8');
const CALL = /\b(ok|must|mustNot|mustInDs|mustNotInDs)\(\s*'((?:[^'\\]|\\.)*)'/g;

const STRUCT_KINDS = { must: 1, mustNot: 1, mustInDs: 1, mustNotInDs: 1 };
const calls = [];
let m;
while ((m = CALL.exec(src))) calls.push({ kind: m[1], name: m[2], from: CALL.lastIndex });

// 提醒用：ok() 里其实也拿源码做正则的（口径上归行为，但重构时要留意）
const sourceyOk = [];
for (let i = 0; i < calls.length; i++) {
  const c = calls[i];
  if (STRUCT_KINDS[c.kind]) continue;
  const body = src.slice(c.from, i + 1 < calls.length ? calls[i + 1].from : src.length);
  if (/\.test\(s\)|s\.match\(|\.exec\(s\)|schemaBlock\(/.test(body)) sourceyOk.push(c.name);
}

const struct = Array.from(new Set(calls.filter((c) => STRUCT_KINDS[c.kind]).map((c) => c.name))).sort();
const byKind = (k) => calls.filter((c) => c.kind === k).length;

console.log('断言调用点: ' + calls.length +
  '（ok ' + byKind('ok') + ' / must ' + byKind('must') + ' / mustNot ' + byKind('mustNot') +
  ' / mustInDs ' + byKind('mustInDs') + ' / mustNotInDs ' + byKind('mustNotInDs') + '）');
console.log('形态类（QA_TIER=behavior 时跳过）: ' + struct.length + ' 个名字');
console.log('行为类（始终执行）: ' + (calls.length - calls.filter(c => STRUCT_KINDS[c.kind]).length) + ' 个调用点');
if (sourceyOk.length) {
  console.log('ℹ️ 其中 ' + sourceyOk.length + ' 条 ok() 也拿源码做正则（归行为，重构时留意）：');
  sourceyOk.slice(0, 6).forEach((n) => console.log('   · ' + n.slice(0, 80)));
}

if (SHOW) {
  console.log('\n--- 形态类样例（前 6）---');
  struct.slice(0, 6).forEach((n) => console.log('  ' + n.slice(0, 88)));
}

if (WRITE) {
  fs.writeFileSync(TIERS, JSON.stringify({
    _comment: '由 tools/classify-assertions.mjs 生成。口径：must/mustNot/mustInDs/mustNotInDs = 形态类。改动后请重跑本工具。',
    _total: calls.length,
    _structCount: struct.length,
    struct,
  }, null, 1) + '\n', 'utf8');
  console.log('\n✓ 已写入 _qa/tiers.json（' + struct.length + ' 个名字）');
} else {
  console.log('\n（未写文件，加 --write 生成 _qa/tiers.json）');
}
