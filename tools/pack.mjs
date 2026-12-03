#!/usr/bin/env node
/*
 * tools/pack.mjs —— 生成「源码交付包」（只含仓库跟踪的文件）
 *
 * 为什么不再手工打 zip：上一版交给人的 zip 是 1.9 GB / 6.85 GB 解压，
 *   其中 95% 是 Rust target（6.51 GB）与 Gradle 工具链（445 MB），真源码只有 55 MB。
 *   用 `git archive HEAD` 天然只打包被跟踪的文件 —— 忽略规则就是排除清单，不会漏也不会多。
 *
 * 用法：node tools/pack.mjs [--out <文件>]
 * 产物：dist/来点秩序-源码-vNN.zip（vNN 取自 package.json 主版本）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const outArg = argv.indexOf('--out');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const ver = 'v' + String(pkg.version).split('.')[0];
const outFile = outArg >= 0
  ? path.resolve(argv[outArg + 1])
  : path.join(ROOT, 'dist', '来点秩序-源码-' + ver + '.zip');

fs.mkdirSync(path.dirname(outFile), { recursive: true });
if (fs.existsSync(outFile)) fs.rmSync(outFile);

execFileSync('git', [
  '-C', ROOT, 'archive', '--format=zip', '--prefix=来点秩序/', '-o', outFile, 'HEAD',
], { stdio: ['ignore', 'pipe', 'inherit'] });

const size = fs.statSync(outFile).size;
const tracked = Number(execFileSync('git', ['-C', ROOT, 'ls-files'], { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean).length);

const MB = (size / 1024 / 1024);
console.log('✓ ' + outFile);
console.log('  跟踪文件 ' + tracked + ' 个 · 压缩后 ' + MB.toFixed(1) + ' MB');
if (MB > 80) {
  console.error('✗ 超过 80 MB 预算：检查是否把构建产物误提交了（git ls-files | grep -E "target/|.toolchain/"）');
  process.exit(1);
}
console.log('\n解压后可直接：node tools/build.mjs --check && node tools/gate.mjs');
