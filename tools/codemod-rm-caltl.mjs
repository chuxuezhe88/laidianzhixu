// 一次性 codemod：摘掉所有日历 / 时间线视图声明，以及 54-GRAN_OPTS 里的两条分发
// 用法：node tools/codemod-rm-caltl.mjs           （执行）
//       node tools/codemod-rm-caltl.mjs --dry     （只报告将删除的键）
// 设计：按花括号配对找对象，避免手改 24 处导致逗号/换行错位；幂等（再跑一次会报 0 处）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DRY = process.argv.includes('--dry');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TITLE = path.join(ROOT, 'src/app/20-TITLE.js');
const GRAN = path.join(ROOT, 'src/app/54-GRAN_OPTS.js');

function stripViews(src) {
  const removed = [];
  let out = '';
  let i = 0;
  while (i < src.length) {
    const k = src.indexOf("{key:'", i);
    if (k < 0) { out += src.slice(i); break }
    let start = k;
    while (start > 0 && (src[start - 1] === ' ' || src[start - 1] === '\t')) start--;
    let depth = 0, j = k, end = -1;
    for (; j < src.length; j++) {
      const ch = src[j];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = j + 1; break } }
    }
    if (end < 0) { out += src.slice(i); break }
    const obj = src.slice(k, end);
    if (/type:'(calendar|timeline)'/.test(obj)) {
      let e = end;
      while (e < src.length && /\s/.test(src[e])) e++;
      if (src[e] === ',') { e++; while (e < src.length && /\s/.test(src[e])) e++; }
      const key = (obj.match(/key:'([^']+)'/) || [])[1];
      removed.push(key);
      out += src.slice(i, start);
      i = e;
    } else {
      out += src.slice(i, end);
      i = end;
    }
  }
  return { out, removed };
}

const titleSrc = fs.readFileSync(TITLE, 'utf8');
const r1 = stripViews(titleSrc);

let granSrc = fs.readFileSync(GRAN, 'utf8');
const before = granSrc;
granSrc = granSrc
  .replace(/\n?[ \t]*if\(v\.type==='timeline'\)return timelineHTML\(v\);/, '')
  .replace(/\n?[ \t]*if\(v\.type==='calendar'\)return calendarHTML\(v\);/, '');
const dispatchRemoved = (before.match(/type==='(timeline|calendar)'/g) || []).length - (granSrc.match(/type==='(timeline|calendar)'/g) || []).length;

console.log('将删除视图 ' + r1.removed.length + ' 个：' + r1.removed.join(', '));
console.log('将删除分发 ' + dispatchRemoved + ' 条');
if (DRY) process.exit(0);

fs.writeFileSync(TITLE, r1.out, 'utf8');
fs.writeFileSync(GRAN, granSrc, 'utf8');

const left = (r1.out.match(/type:'(calendar|timeline)'/g) || []).length;
console.log('残留 calendar/timeline 声明 = ' + left);
console.log('done');
