// _qa/module_guard.js —— 「新增一个数据集必须登记」的守卫
//
// 为什么需要它：
//   加一个数据集要同时改 7 处（STRUCT / SCHEMA / PAGES / TITLE / LABELERS / 手机白名单 / 同步），
//   漏哪一处都不报错，表现只是"页面缺一块"或"显示原始 id"。28 个数据集之后靠人记已经不可靠。
//
// 它怎么工作（关键设计）：
//   不在代码里猜"应该有什么"，而是维护一张**显式的 EXPECT 表**。
//   新增数据集必须往表里加一行，否则断言红；删数据集不删行，也红。
//   表里的每一项都对应一条可核对的代码事实，所以"漏登记"变成"表与代码不一致"，机器能查。
//
// 用法：
//   node _qa/module_guard.js            # 断言（失败退出码 1）
//   node _qa/module_guard.js --report   # 打印当前真实登记情况，用于补 EXPECT 表

'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const RAW = fs.readFileSync(APP, 'utf8');

// ---------------------------------------------------------------------------
// 一、去注释（只在字符串外识别 // 与 /* */）
// 为什么不用正则：源码里有 'https://…' 这种字符串，正则会把 // 之后的代码一起吃掉。
// ---------------------------------------------------------------------------
function stripComments(src) {
  let out = '';
  let i = 0;
  let q = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (q) {
      out += c;
      if (c === '\\') { out += n || ''; i += 2; continue; }
      if (c === q) q = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'") { q = c; out += c; i++; continue; }
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}
const s = stripComments(RAW);

// ---------------------------------------------------------------------------
// 二、取对象字面量的一级键（花括号计深度 + 顶层逗号切分）
// ---------------------------------------------------------------------------
function braceBody(startIdx) {
  let d = 0;
  let i = startIdx;
  for (; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}') { d--; if (d === 0) break; }
  }
  return s.slice(startIdx + 1, i);
}
function splitTop(body) {
  const parts = [];
  let d = 0, cur = '', q = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) {
      cur += c;
      if (c === '\\') { cur += body[++i] || ''; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '{' || c === '[' || c === '(') d++;
    else if (c === '}' || c === ']' || c === ')') d--;
    if (c === ',' && d === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts;
}
function objKeys(name) {
  const marker = 'var ' + name + '={';
  const at = s.indexOf(marker);
  if (at < 0) return [];
  const body = braceBody(s.indexOf('{', at));
  const keys = [];
  splitTop(body).forEach(function (p) {
    const m = p.match(/^\s*([a-zA-Z][a-zA-Z0-9]*)\s*:/);
    if (m) keys.push(m[1]);
  });
  return keys;
}

// ---------------------------------------------------------------------------
// 三、从源码里取事实
// ---------------------------------------------------------------------------
const schemaStart = s.indexOf('var SCHEMA=');
const pagesStart = s.indexOf('var PAGES=', schemaStart);
const groupsStart = s.indexOf('var GROUPS=', pagesStart);

const schemaSrc = s.slice(schemaStart, pagesStart);
const pagesSrc = s.slice(pagesStart, groupsStart > 0 ? groupsStart : s.length);

// SCHEMA 的一级键就是数据集名（`ds:{label:` 顶格）
const ALL_DS = [];
schemaSrc.replace(/^([a-z][a-zA-Z]*):\{label:/gm, function (_, k) { ALL_DS.push(k); return ''; });

// PAGES 里出现过的 ds（视图声明）
const PAGE_DS = {};
pagesSrc.replace(/ds:'([a-zA-Z]+)'/g, function (_, k) { PAGE_DS[k] = 1; return ''; });

const MOBILE_W = objKeys('MOBILE_WRITE');
const MOBILE_C = objKeys('MOBILE_CREATE');
const TITLES = objKeys('TITLE');
const TITLEFNS = objKeys('TITLEFN');   // 标题函数：habitlog / pomodoro 走这里，不重复登记 TITLE
const LABELERS = objKeys('LABELERS');

const has = (arr, k) => arr.indexOf(k) >= 0;

// ---------------------------------------------------------------------------
// 四、EXPECT 表（唯一需要人维护的地方）
//   page  : 'view' 必须有视图；'none' 刻意没有视图（必须写理由）
//   mobile: 'w' 手机可写/可建；'ro' 手机只读（不得出现在 MOBILE_*）
//   title : 需要标题函数；labeler: 需要显示名解析
// ---------------------------------------------------------------------------
const EXPECT = {
  // —— 开发 ——
  task:           { page: 'view', mobile: 'w',  title: true,  labeler: true  },
  release:        { page: 'none', mobile: 'ro', title: true,  labeler: false, why: '无独立页面，仅在版本/发布相关派生中使用' },
  // —— 媒体 ——
  mediaplatform:  { page: 'view', mobile: 'ro', title: true,  labeler: false },
  idea:           { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  mplan:          { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  mstat:          { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  // —— 内容 ——
  collection:     { page: 'view', mobile: 'w',  title: true,  labeler: true  },
  note:           { page: 'view', mobile: 'w',  title: true,  labeler: false },
  topic:          { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  qa:             { page: 'view', mobile: 'w',  title: true,  labeler: false },
  // —— 关卡与行动 ——
  level:          { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  action:         { page: 'view', mobile: 'w',  title: true,  labeler: true  },
  habit:          { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  habitlog:       { page: 'view', mobile: 'w',  title: true,  labeler: true  },
  routineplan:    { page: 'view', mobile: 'w',  title: true,  labeler: true  },
  routineitem:    { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  achieve:        { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  ending:         { page: 'view', mobile: 'ro', title: true,  labeler: true  },
  quality:        { page: 'view', mobile: 'ro', title: true,  labeler: false },
  // —— 复盘 ——
  daily:          { page: 'view', mobile: 'ro', title: false, labeler: false },
  monthly:        { page: 'view', mobile: 'ro', title: false, labeler: false },
  weekly:         { page: 'view', mobile: 'ro', title: true,  labeler: false },
  yearly:         { page: 'view', mobile: 'ro', title: true,  labeler: false },   // 【v84】年报
  pomodoro:       { page: 'view', mobile: 'ro', title: false, labeler: true  },
  // —— 纪念日 ——
  anniversary:    { page: 'view', mobile: 'ro', title: true,  labeler: false },
  // —— 记账 ——
  ledger:         { page: 'view', mobile: 'ro', title: false, labeler: true  },
  account:        { page: 'view', mobile: 'ro', title: false, labeler: true  },
  billcat:        { page: 'none', mobile: 'ro', title: true,  labeler: true,  why: '无独立视图，在记账统计视图内联维护' },
  entry:          { page: 'view', mobile: 'w',  title: false, labeler: true  }
};

// ---------------------------------------------------------------------------
// 五、断言
// ---------------------------------------------------------------------------
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [PASS] ' + name); }
  else { fail++; console.log('  [FAIL] ' + name + (extra !== undefined ? (' -> ' + JSON.stringify(extra)) : '')); }
}

if (process.argv.indexOf('--report') >= 0) {
  const rows = ALL_DS.map(function (d) {
    return {
      ds: d,
      page: PAGE_DS[d] ? 'view' : 'none',
      mobile: (has(MOBILE_W, d) || has(MOBILE_C, d)) ? 'w' : 'ro',
      title: has(TITLES, d),
      labeler: has(LABELERS, d)
    };
  });
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

console.log('===== 模块登记守卫 =====');
ok('SCHEMA 数据集数量 = ' + ALL_DS.length + '（与 EXPECT 表一致）',
  ALL_DS.length === Object.keys(EXPECT).length, { schema: ALL_DS.length, expect: Object.keys(EXPECT).length });

ALL_DS.forEach(function (d) {
  const e = EXPECT[d];
  ok('[' + d + '] 已在 EXPECT 表登记（新增数据集必须补一行）', !!e);
  if (!e) return;
  if (e.page === 'view') {
    ok('[' + d + '] 有页面视图（PAGES 里出现 ds:' + d + "')", !!PAGE_DS[d]);
  } else {
    ok('[' + d + '] 标记为无视图，但代码里出现了视图 → 要么补进表，要么删视图',
      !PAGE_DS[d], '理由记录：' + e.why);
  }
  if (e.mobile === 'ro') {
    ok('[' + d + '] 声明手机只读，不得出现在 MOBILE_WRITE / MOBILE_CREATE',
      !has(MOBILE_W, d) && !has(MOBILE_C, d));
  } else {
    ok('[' + d + '] 声明手机可写，必须出现在 MOBILE_WRITE 或 MOBILE_CREATE',
      has(MOBILE_W, d) || has(MOBILE_C, d));
  }
  if (e.title) ok('[' + d + '] 有 TITLE 或 TITLEFN（否则标题显示「未命名」）',
    has(TITLES, d) || has(TITLEFNS, d));
  if (e.labeler) ok('[' + d + '] 有 LABELERS 条目（否则关联字段显示原始 id）', has(LABELERS, d));
});

Object.keys(EXPECT).forEach(function (d) {
  ok('EXPECT 表里的 [' + d + '] 在 SCHEMA 中真实存在（删数据集要同步删行）', ALL_DS.indexOf(d) >= 0);
});

console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
process.exit(fail ? 1 : 0);
