// 通用小工具：按**行号区间**删除（1 起，含首尾），带首尾内容校验，避免锚点误匹配。
// 用法：node tools/cut-range.mjs <文件> <起> <止> "<起始行应包含>" "<结束行应包含>" [--dry]
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2).filter((a) => a !== '--dry');
const DRY = process.argv.includes('--dry');
const [file, sRaw, eRaw, expectStart, expectEnd] = args;
if (!file || !sRaw || !eRaw) { console.error('用法不完整'); process.exit(2) }
const abs = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
const lines = fs.readFileSync(abs, 'utf8').split('\n');
const s = Number(sRaw), e = Number(eRaw);
if (!(s >= 1 && e >= s && e <= lines.length)) { console.error('行号越界'); process.exit(1) }
if (expectStart && !lines[s - 1].includes(expectStart)) { console.error('起始行内容不符：' + lines[s - 1].slice(0, 80)); process.exit(1) }
if (expectEnd && !lines[e - 1].includes(expectEnd)) { console.error('结束行内容不符：' + lines[e - 1].slice(0, 80)); process.exit(1) }
console.log('删除 ' + (e - s + 1) + ' 行 → ' + abs);
console.log('  首：' + lines[s - 1].trim().slice(0, 80));
console.log('  末：' + lines[e - 1].trim().slice(0, 80));
if (DRY) process.exit(0);
fs.writeFileSync(abs, lines.slice(0, s - 1).concat(lines.slice(e)).join('\n'), 'utf8');
console.log('已写入');
