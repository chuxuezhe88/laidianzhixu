// 通用小工具：按"行锚点"删除一段源码（含首尾），带前置校验，避免花括号匹配吃穿文件。
// 用法：node tools/cut-lines.mjs <文件> "<起始行内片段>" "<结束行内片段>" [--dry]
// 语义：找到第一个**包含**起始片段的行，再找其后第一个包含结束片段的行，删除 [起, 止] 整段。
// 校验：起始片段必须唯一命中（否则报错不动手）；结束锚找不到也报错不动手。
import fs from 'node:fs';
import path from 'node:path';

const [file, startNeedle, endNeedle] = process.argv.slice(2).filter((a) => a !== '--dry');
const DRY = process.argv.includes('--dry');
if (!file || !startNeedle || !endNeedle) {
  console.error('用法：node tools/cut-lines.mjs <文件> "<起始片段>" "<结束片段>" [--dry]');
  process.exit(2);
}
const abs = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
const src = fs.readFileSync(abs, 'utf8');
const lines = src.split('\n');
const hits = lines.map((l, i) => (l.includes(startNeedle) ? i : -1)).filter((i) => i >= 0);
if (hits.length !== 1) {
  console.error('✗ 起始锚命中 ' + hits.length + ' 处（要求恰好 1 处）：' + startNeedle);
  process.exit(1);
}
const s = hits[0];
let e = -1;
for (let i = s; i < lines.length; i++) { if (lines[i].includes(endNeedle)) { e = i; break } }
if (e < 0) { console.error('✗ 结束锚未找到：' + endNeedle); process.exit(1) }
const removed = lines.slice(s, e + 1);
console.log('删除 ' + (e - s + 1) + ' 行 → ' + abs);
console.log('  首：' + removed[0].trim().slice(0, 90));
console.log('  末：' + removed[removed.length - 1].trim().slice(0, 90));
if (DRY) { console.log('（dry，未写入）'); process.exit(0) }
fs.writeFileSync(abs, lines.slice(0, s).concat(lines.slice(e + 1)).join('\n'), 'utf8');
console.log('已写入');
