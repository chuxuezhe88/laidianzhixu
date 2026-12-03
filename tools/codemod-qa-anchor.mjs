#!/usr/bin/env node
/*
 * tools/codemod-qa-anchor.mjs —— 一次性 codemod：把 51 个套件从「锚 boot 字面量」改为「锚页面标记」
 *
 * 改前（每个套件各自复制的一份）：
 *   const bootAnchor = '  tryReconnect();\n}';
 *   if (s.indexOf(bootAnchor) < 0) throw new Error('boot anchor not found');
 *   s = s.replace(bootAnchor, '  tryReconnect();\n  __qaExpose();\n}');
 *   s = s.replace('function boot(){', api + '\nfunction boot(){');
 *
 * 改后：
 *   · 页面在 boot 之前留一行 `QA-EXPOSE-ANCHOR` 标记，套件只往这个标记前插入 __qaExpose 定义；
 *   · 页面自己在 boot 末尾 `if (typeof __qaExpose === 'function') __qaExpose();`
 *     → 套件不再需要改调用点，boot 的结构/签名怎么改都不影响它们。
 *
 * 用法：node tools/codemod-qa-anchor.mjs [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA = path.resolve(__dirname, '..', '_qa');
const DRY = process.argv.includes('--dry');
const ANCHOR = '/* QA-EXPOSE-ANCHOR */';

const files = fs.readdirSync(QA).filter((f) => /\.js$/.test(f));
let touched = 0;
const report = [];

for (const f of files) {
  const p = path.join(QA, f);
  const before = fs.readFileSync(p, 'utf8');
  let after = before;

  // ① 插入点：'function boot(){' → 页面标记
  after = after.split("'function boot(){'").join("'" + ANCHOR + "'");

  // ② 删掉所有 bootAnchor 相关行（定义 / 断言 / 替换调用）
  after = after
    .split('\n')
    .filter((line) => {
      if (/\bbootAnchor\b/.test(line)) return false;
      // 无变量版本：s=s.replace('  tryReconnect();\n}','  tryReconnect();\n  __qaExpose();\n}')
      if (/replace\(\s*['"]\s{2}tryReconnect\(\);\\n\}\s*['"]/.test(line)) return false;
      return true;
    })
    .join('\n');

  if (after !== before) {
    if (!DRY) fs.writeFileSync(p, after, 'utf8');
    touched++;
    report.push(f);
  }
}

console.log((DRY ? '[dry] ' : '') + '已改写 ' + touched + ' 个套件');
if (report.length <= 12) report.forEach((f) => console.log('  ' + f));
else console.log('  …… 共 ' + report.length + ' 个');
