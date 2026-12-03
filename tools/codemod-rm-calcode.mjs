// 一次性 codemod：删除日历 / 时间线的**死代码**（视图已在 v93 删除）
// 用法：node tools/codemod-rm-calcode.mjs [--dry]
// 处理：
//   · 43-routineDaySlots.js：打卡日历整块（calState / CAL_* / calSourcesOf / calFieldOf / calNoun / calUnit /
//     calRowTitle / calRowMeta / calMove / calendarHTML）
//   · 31-reviewHTML.js：timelineHTML 函数（含其头注释）
//   · 60-onFileDrag.js：calmove / caltoday / calday 三个 action
//   · 37-ovItem.js：viewDesc 里的 calendar / timeline 文案
// 幂等：再跑一次会报"已无残留"。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DRY = process.argv.includes('--dry');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (f) => path.join(ROOT, 'src/app', f);
const report = [];

function cutBetween(src, startNeedle, endNeedle, mustContain, mustNotContain) {
  const a = src.indexOf(startNeedle);
  if (a < 0) return { src, removed: 0, why: '起点未找到' };
  const b = src.indexOf(endNeedle, a);
  if (b < 0) return { src, removed: 0, why: '终点未找到' };
  const block = src.slice(a, b);
  if (mustContain && block.indexOf(mustContain) < 0) return { src, removed: 0, why: '块内缺 ' + mustContain };
  if (mustNotContain && block.indexOf(mustNotContain) >= 0) return { src, removed: 0, why: '块内误含 ' + mustNotContain };
  return { src: src.slice(0, a) + src.slice(b), removed: block.split('\n').length, why: '' };
}

function cutFunc(src, sig) {
  const a = src.indexOf(sig);
  if (a < 0) return { src, removed: 0, why: '函数未找到' };
  let depth = 0, end = -1;
  for (let i = a; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break } }
  }
  if (end < 0) return { src, removed: 0, why: '括号未闭合' };
  // 往前吃掉紧邻的注释块（以 // 开头的连续行）
  let start = a;
  for (;;) {
    const prevNl = src.lastIndexOf('\n', start - 1);
    if (prevNl < 0) break;
    const line = src.slice(prevNl + 1, start).trim();
    if (!line.startsWith('//')) break;
    start = prevNl + 1;
  }
  return { src: src.slice(0, start) + src.slice(end).replace(/^\n+/, ''), removed: 1, why: '' };
}

// 1) 打卡日历整块
let f = P('43-routineDaySlots.js');
let src = fs.readFileSync(f, 'utf8');
let r = cutBetween(src, '// 【第八批·追加·2026-10-15】打卡日历：月历网格',
  '// 今日到期任务（含已逾期、尚未完成）', 'function calendarHTML(', 'function dueTaskHTML(');
report.push('43-routineDaySlots.js: ' + (r.why || '删除 ' + r.removed + ' 行'));
if (!r.why && !DRY) fs.writeFileSync(f, r.src, 'utf8');

// 2) timelineHTML
f = P('31-reviewHTML.js');
src = fs.readFileSync(f, 'utf8');
r = cutFunc(src, 'function timelineHTML(view){');
report.push('31-reviewHTML.js: ' + (r.why || '删除 timelineHTML（含头注释）'));
if (!r.why && !DRY) fs.writeFileSync(f, r.src, 'utf8');

// 3) 三个日历 action
f = P('60-onFileDrag.js');
src = fs.readFileSync(f, 'utf8');
const actBlock = [
  "  // 【第八批·追加】打卡日历：翻月 / 回今天 / 选中某天（均只改内存态 ui.cal，不落盘、不触发保存）",
  "  if(a==='calmove')return calMove(Number(act.getAttribute('data-d'))||0);",
  "  if(a==='caltoday'){var cst=calState(),ctd=todayStr();cst.ym=ctd.slice(0,7);cst.day=ctd;return refreshAll()}",
  "  if(a==='calday'){calState().day=act.getAttribute('data-day')||todayStr();return refreshAll()}",
  '',
].join('\n');
if (src.indexOf(actBlock) >= 0) {
  report.push('60-onFileDrag.js: 删除 3 个日历 action');
  if (!DRY) fs.writeFileSync(f, src.replace(actBlock, ''), 'utf8');
} else {
  report.push('60-onFileDrag.js: 未找到整块（可能已删）');
}

// 4) viewDesc 文案
f = P('37-ovItem.js');
src = fs.readFileSync(f, 'utf8');
const before = src;
src = src.replace(/timeline:'按目标时间排列',\s*/, '').replace(/calendar:'月历：按主日期高亮，点某天看当天的明细（可点开编辑）',\s*/, '');
report.push('37-ovItem.js: ' + (src === before ? '未找到 viewDesc 文案例' : '删除 calendar/timeline 文案'));

console.log(report.join('\n'));
if (!DRY) console.log('done');
