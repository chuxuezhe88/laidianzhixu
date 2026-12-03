#!/usr/bin/env node
/*
 * tools/check-assertions.mjs —— 「新增断言只写行为式」闸门（欠账 #1 的止血带）
 *
 * 背景：data.js 里 must/mustNot/mustInDs/mustNotInDs 的定义就是「对源码文本做正则」。
 *   它们防结构被误改，代价是行为不变的重构也会红——形态断言已占 55%，且每加一条就加深锁定。
 *   光靠自觉（"下次重构再改"）不会收敛，所以把**形态集合做成基线**，只允许缩、不允许涨。
 *
 * 口径（与 tools/classify-assertions.mjs 完全一致，别在别处另发明一套）：
 *   · 形态类  = must / mustNot / mustInDs / mustNotInDs
 *   · 源码耦合的 ok = ok(...) 但函数体里对产物做正则/查找（.test(s) / s.match( / .exec(s) / s.indexOf( / schemaBlock(
 *     这类虽然调用名是 ok，本质仍是形态断言；新增时同样判红。
 *   · 其余 ok(...) 才是真正的行为式断言。
 *
 * 闸门规则（--check，默认）：
 *   ① 基线文件存在且可解析
 *   ② 新增形态断言 = 0（当前形态名 ∉ 基线）
 *   ③ 新增「ok + 源码正则」= 0
 *   ④ _qa/tiers.json 与当前形态集合一致（否则 QA_TIER=behavior 会跳过错误的集合）
 *   ⑤ 基线里没有已不存在的形态名（有 → 提示跑 --update 收紧，防止基线虚胖）
 *
 * 用法：
 *   node tools/check-assertions.mjs --check
 *   node tools/check-assertions.mjs --update             # 只允许缩小；新增会拒绝
 *   node tools/check-assertions.mjs --update --allow-growth   # 例外：需要评审理由
 *   node tools/check-assertions.mjs --show               # 列出新增/删除明细
 *   自测可传 --data/--baseline/--tiers 指向临时文件
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const DATA = path.resolve(ROOT, opt('--data', path.join('_qa', 'data.js')));
const BASE = path.resolve(ROOT, opt('--baseline', path.join('_qa', 'assertion-baseline.json')));
const TIERS = path.resolve(ROOT, opt('--tiers', path.join('_qa', 'tiers.json')));

const MODE = has('--update') ? 'update' : (has('--show') ? 'show' : 'check');
const ALLOW_GROWTH = has('--allow-growth');

const CALL = /\b(ok|must|mustNot|mustInDs|mustNotInDs)\(\s*'((?:[^'\\]|\\.)*)'/g;
const STRUCT_KINDS = { must: 1, mustNot: 1, mustInDs: 1, mustNotInDs: 1 };
const SOURCEY = /\.test\(s\)|s\.match\(|\.exec\(s\)|s\.indexOf\(|schemaBlock\(/;

function scan() {
  const src = fs.readFileSync(DATA, 'utf8');
  const calls = [];
  let m;
  while ((m = CALL.exec(src))) calls.push({ kind: m[1], name: m[2], from: CALL.lastIndex });
  const shape = Array.from(new Set(calls.filter((c) => STRUCT_KINDS[c.kind]).map((c) => c.name))).sort();
  const sourceyOk = [];
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    if (STRUCT_KINDS[c.kind]) continue;
    const body = src.slice(c.from, i + 1 < calls.length ? calls[i + 1].from : src.length);
    if (SOURCEY.test(body)) sourceyOk.push(c.name);
  }
  return { calls, shape, sourceyOk: Array.from(new Set(sourceyOk)).sort() };
}

function readBase() {
  if (!fs.existsSync(BASE)) return null;
  try { return JSON.parse(fs.readFileSync(BASE, 'utf8')); }
  catch (e) { return { _corrupt: String(e && e.message || e) }; }
}

function writeBaseline(cur, nextShape, nextSourcey) {
  fs.writeFileSync(BASE, JSON.stringify({
    _comment: '由 tools/check-assertions.mjs 生成（v106.1 起）。形态集合只许缩不许涨；新增断言请写成行为式 ok(...)。',
    _shapeCount: nextShape.length,
    _sourceyOkCount: nextSourcey.length,
    shape: nextShape,
    sourceyOk: nextSourcey,
  }, null, 1) + '\n', 'utf8');
}

function writeTiers(cur) {
  fs.writeFileSync(TIERS, JSON.stringify({
    _comment: '由 tools/check-assertions.mjs / classify-assertions.mjs 生成。口径：must/mustNot/mustInDs/mustNotInDs = 形态类。',
    _total: cur.calls.length,
    _structCount: cur.shape.length,
    struct: cur.shape,
  }, null, 1) + '\n', 'utf8');
}

const cur = scan();
const base = readBase();

// ---------- update：只许缩，除非显式 --allow-growth ----------
if (MODE === 'update') {
  const b = base && Array.isArray(base.shape) ? base : { shape: [], sourceyOk: [] };
  if (!fs.existsSync(BASE)) {
    writeBaseline(cur, cur.shape, cur.sourceyOk);
    writeTiers(cur);
    console.log('✓ 已建立初始基线：形态 ' + cur.shape.length + ' / 源码耦合 ok ' + cur.sourceyOk.length + ' / 共 ' + cur.calls.length + ' 条断言');
    process.exit(0);
  }
  const newShape = cur.shape.filter((n) => !b.shape.includes(n));
  const newSourcey = cur.sourceyOk.filter((n) => !b.sourceyOk.includes(n));
  if ((newShape.length || newSourcey.length) && !ALLOW_GROWTH) {
    console.log('✗ 拒绝更新基线：检测到新增的形态断言 / 源码耦合 ok');
    newShape.forEach((n) => console.log('   · must*  ' + n.slice(0, 90)));
    newSourcey.forEach((n) => console.log('   · ok+源码 ' + n.slice(0, 90)));
    console.log('\n把这些断言改写成行为式（读 DOM / 运行时 / appvm 数据）再跑 --update。');
    process.exit(2);
  }
  writeBaseline(cur, cur.shape, cur.sourceyOk);
  writeTiers(cur);
  console.log('✓ 基线已收紧：形态 ' + b.shape.length + ' → ' + cur.shape.length +
    ' / 源码耦合 ok ' + (b.sourceyOk ? b.sourceyOk.length : 0) + ' → ' + cur.sourceyOk.length +
    (newShape.length || newSourcey.length ? '（--allow-growth 例外：+' + (newShape.length + newSourcey.length) + '）' : ''));
  process.exit(0);
}

// ---------- show：明细 ----------
if (MODE === 'show') {
  console.log('当前：形态 ' + cur.shape.length + ' / 源码耦合 ok ' + cur.sourceyOk.length + ' / 共 ' + cur.calls.length + ' 条');
  if (base && base.shape) {
    const add = cur.shape.filter((n) => !base.shape.includes(n));
    const gone = base.shape.filter((n) => !cur.shape.includes(n));
    console.log('新增形态（应为 0）：' + (add.length ? '\n   · ' + add.join('\n   · ') : '0'));
    console.log('基线里已不存在（请 --update 收紧）：' + (gone.length ? '\n   · ' + gone.join('\n   · ') : '0'));
  }
  process.exit(0);
}

// ---------- check：闸门 ----------
const ok = [];
const bad = [];
function check(name, pass, note) {
  (pass ? ok : bad).push(name + (note ? '  (' + note + ')' : ''));
  console.log((pass ? '[PASS] ' : '[FAIL] ') + name + (note ? '  → ' + note : ''));
}

check('基线文件存在且可解析', !!base && !base._corrupt && Array.isArray(base.shape),
  base ? (base._corrupt || ('形态 ' + base.shape.length + ' 条')) : '缺 ' + path.relative(ROOT, BASE));

const bShape = (base && base.shape) || [];
const bSourcey = (base && base.sourceyOk) || [];
const newShape = cur.shape.filter((n) => !bShape.includes(n));
const newSourcey = cur.sourceyOk.filter((n) => !bSourcey.includes(n));
const staleShape = bShape.filter((n) => !cur.shape.includes(n));
const staleSourcey = bSourcey.filter((n) => !cur.sourceyOk.includes(n));

check('新增形态断言 = 0（新断言必须是行为式）', newShape.length === 0,
  newShape.length ? newShape.slice(0, 5).join(' | ') + (newShape.length > 5 ? ' …共 ' + newShape.length : '') : '0');
check('新增「ok + 源码正则」= 0', newSourcey.length === 0,
  newSourcey.length ? newSourcey.slice(0, 5).join(' | ') + (newSourcey.length > 5 ? ' …共 ' + newSourcey.length : '') : '0');

let tiersOk = false, tiersNote = '缺 tiers.json';
try {
  const t = JSON.parse(fs.readFileSync(TIERS, 'utf8'));
  const same = Array.isArray(t.struct) && t.struct.length === cur.shape.length &&
    t.struct.slice().sort().join('\u0001') === cur.shape.join('\u0001');
  tiersOk = same;
  tiersNote = same ? ('形态 ' + t.struct.length + ' 条一致') : ('不一致：tiers ' + (t.struct ? t.struct.length : '?') + ' / 当前 ' + cur.shape.length);
} catch (e) { tiersNote = '读取失败：' + (e && e.message) }
check('tiers.json 与当前形态集合一致', tiersOk, tiersNote);

check('基线已收紧（没有已不存在的形态名）', staleShape.length === 0 && staleSourcey.length === 0,
  (staleShape.length || staleSourcey.length)
    ? ('形态 ' + staleShape.length + ' / 源码耦合 ' + staleSourcey.length + '，跑 --update 收紧')
    : '0');

console.log('\n===== 断言闸门: ' + ok.length + ' 通过 / ' + bad.length + ' 失败（形态 ' + cur.shape.length +
  ' / 源码耦合 ok ' + cur.sourceyOk.length + ' / 共 ' + cur.calls.length + ' 条）=====');
if (bad.length) {
  console.log('\n规则：新断言只能写成行为式 ok(...)——读 DOM、读运行时数据或纯函数结果；');
  console.log('     确需新增形态断言时，跑 --update --allow-growth 并在评审里说明理由。');
  process.exit(1);
}
