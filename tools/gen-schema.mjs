#!/usr/bin/env node
/*
 * tools/gen-schema.mjs —— 数据模型一致性校验（P1）
 *
 * 为什么要有它：同一个数据集要在 10 张并行登记表里各写一次
 *   （SCHEMA / STRUCT / TITLE / SECT2 / DATE_F / SYNC_TYPES / SYNC_DSMAP / MOBILE_WRITE / POOL_SCOPE / BACKLINKS / ROLLUPS）。
 *   漏写任何一处，代码里都不报错 —— 表现是「这条数据不同步 / 没有日期高亮 / 反链永远是空」，
 *   只能靠人肉发现。代码里为此写了 60 处「静默」警告 + 一套静态断言，仍在漏。
 *
 * 这个脚本把「漏登」变成**构建失败**：它把真实的表对象跑出来（vm + DOM/localStorage 全桩），
 * 再做交叉校验。规矩只有一条：**一张表里出现的数据集，必须在 SCHEMA 里存在；
 * SCHEMA 里的数据集，该登记的表必须登记**。
 *
 * 用法：
 *   node tools/gen-schema.mjs           # 校验（同 --check）
 *   node tools/gen-schema.mjs --check   # 校验（进 gate，失败 exit 1）
 *   node tools/gen-schema.mjs --dump    # 打印各表规模，排查用
 *
 * 退出码：0 一致 / 1 有问题 / 2 连表都跑不出来（源码被改坏）。
 */
import { loadApp } from './lib/appvm.mjs';

// ---------- 1. 把真实表跑出来（加载器与单测共用 tools/lib/appvm.mjs）----------
const DUMP = process.argv.includes('--dump');

let T = null;
try {
  T = loadApp();
} catch (e) {
  console.error('✗ 表跑不出来：' + (e && e.message));
  console.error('  （先跑 node tools/build.mjs 与 node _qa/data.js 排除语法问题）');
  process.exit(2);
}
if (!T || !T.SCHEMA || !T.STRUCT) {
  console.error('✗ 导出为空：SCHEMA / STRUCT 没拿到');
  process.exit(2);
}

// ---------- 4. 基础索引 ----------
const SCHEMA = T.SCHEMA || {};
const STRUCT = T.STRUCT || { lists: [], groups: {} };
const TITLE = T.TITLE || {};
const TITLEFN = T.TITLEFN || {};
const SECT2 = T.SECT2 || {};
const DATE_F = T.DATE_F || {};
const SYNC_TYPES = T.SYNC_TYPES || {};
const SYNC_DSMAP = T.SYNC_DSMAP || {};
const MOBILE_WRITE = T.MOBILE_WRITE || {};
const POOL_SCOPE = T.POOL_SCOPE || {};
const BACKLINKS = T.BACKLINKS || {};
const ROLLUPS = T.ROLLUPS || {};
const PAGES = T.PAGES || [];

const dsKeys = Object.keys(SCHEMA);
const dsSet = new Set(dsKeys);

// ⚠️ 命名有**两套**：STRUCT 路径是**集合名**（'dev/tasks'），SCHEMA 的 ds 是**单数**（'task'）。
//   path → ds 的唯一权威是 SYNC_DSMAP（冲突副本取名也用它）；STRUCT 只提供集合键。
const pathColl = {};
const pathDs = {};
STRUCT.lists.forEach((k) => { pathColl[k] = k; pathDs[k] = SYNC_DSMAP[k] || k });
Object.keys(STRUCT.groups).forEach((g) => {
  (STRUCT.groups[g] || []).forEach((kk) => {
    const p = g + '/' + kk;
    pathColl[p] = kk;
    pathDs[p] = SYNC_DSMAP[p] || kk;
  });
});
const dsPaths = {};
Object.keys(pathDs).forEach((p) => {
  const ds = pathDs[p];
  (dsPaths[ds] = dsPaths[ds] || []).push(p);
});

// 字段表：求值失败的单独记下来（某些 fields() 依赖运行时数据）
const fieldCache = {};
const fieldErr = {};
function fieldsOf(ds) {
  if (Object.prototype.hasOwnProperty.call(fieldCache, ds)) return fieldCache[ds];
  let out = null;
  try {
    const f = SCHEMA[ds] && typeof SCHEMA[ds].fields === 'function' ? SCHEMA[ds].fields() : [];
    out = (Array.isArray(f) ? f : []).map((x) => x && x.key).filter(Boolean);
  } catch (e) {
    fieldErr[ds] = String((e && e.message) || e);
    out = [];
  }
  fieldCache[ds] = out;
  return out;
}

// ---------- 5. 交叉校验 ----------
const fails = [];
function fail(cat, msg) { fails.push({ cat, msg }) }

// 5.1 每张表挂的 ds 必须存在（无孤儿）
function checkKeys(table, name) {
  Object.keys(table).forEach((k) => {
    if (!dsSet.has(k)) fail('孤儿', name + ' 里的 "' + k + '" 在 SCHEMA 里不存在');
  });
}
['TITLE', 'SECT2', 'DATE_F', 'ROLLUPS', 'BACKLINKS', 'MOBILE_WRITE'].forEach((n) => checkKeys(T[n] || {}, n));

// 5.2 SCHEMA 的每个数据集：必须有标题字段、节名、同步分型（若在 STRUCT 里）
dsKeys.forEach((ds) => {
  const sc = SCHEMA[ds] || {};
  if (!sc.label) fail('数据集', 'SCHEMA.' + ds + ' 缺 label');
  const fields = fieldsOf(ds);

  // 显示名有两条合法来源：TITLE（真标题字段）或 TITLEFN（派生名，如日报/番茄/流水）
  const hasTitleField = Object.prototype.hasOwnProperty.call(TITLE, ds);
  const hasTitleFn = Object.prototype.hasOwnProperty.call(TITLEFN, ds);
  if (!hasTitleField && !hasTitleFn) {
    fail('未登记', 'SCHEMA.' + ds + ' 既不在 TITLE 也不在 TITLEFN —— recTitle 对它永远返回空串（详情/反链/表格都没名字）');
  } else if (hasTitleField && !hasTitleFn && fields.length && fields.indexOf(TITLE[ds]) < 0) {
    fail('错指', 'TITLE.' + ds + "='" + TITLE[ds] + "' 不是该数据集的字段（现有：" + fields.slice(0, 8).join(',') + '…）');
  }

  if (!Object.prototype.hasOwnProperty.call(SECT2, ds)) {
    fail('未登记', 'SCHEMA.' + ds + ' 没有在 SECT2 登记（记录编辑器第二节标题会退化成业务名）');
  }

  (dsPaths[ds] || []).forEach((p) => {
    if (!Object.prototype.hasOwnProperty.call(SYNC_TYPES, p)) {
      fail('未登记', 'SCHEMA.' + ds + '（' + p + '）没有在 SYNC_TYPES 分型 —— 云同步会静默跳过它');
    }
    if (!Object.prototype.hasOwnProperty.call(SYNC_DSMAP, p)) {
      fail('未登记', 'SCHEMA.' + ds + '（' + p + '）没有在 SYNC_DSMAP 登记 —— 冲突副本无法取名');
    }
  });
});

// 5.3 STRUCT 的每个路径必须有对应的 SCHEMA 数据集
Object.keys(pathDs).forEach((p) => {
  if (!dsSet.has(pathDs[p])) fail('孤儿', 'STRUCT 路径 "' + p + '" 指向的 ds "' + pathDs[p] + '" 在 SCHEMA 里不存在');
  const coll = pathColl[p];
  const g = p.indexOf('/') >= 0 ? p.split('/')[0] : null;
  if (g && !(STRUCT.groups[g] || []).includes(coll)) fail('错位', 'STRUCT 路径 "' + p + '" 不在该组的集合列表里');
});

// 5.4 同步两表必须一一对应，且路径必须真的挂在 STRUCT 上
Object.keys(SYNC_TYPES).forEach((p) => {
  if (!Object.prototype.hasOwnProperty.call(SYNC_DSMAP, p)) fail('错位', 'SYNC_TYPES 有 "' + p + '" 但 SYNC_DSMAP 没有 —— 冲突副本会没有名字');
  if (!Object.prototype.hasOwnProperty.call(pathColl, p)) fail('孤儿', 'SYNC_TYPES 的 "' + p + '" 不在 STRUCT 里');
  const v = SYNC_TYPES[p];
  if (v !== 'A' && v !== 'B') fail('错值', 'SYNC_TYPES["' + p + '"]=' + JSON.stringify(v) + '，只允许 A 或 B');
});
Object.keys(SYNC_DSMAP).forEach((p) => {
  if (!Object.prototype.hasOwnProperty.call(SYNC_TYPES, p)) fail('错位', 'SYNC_DSMAP 有 "' + p + '" 但 SYNC_TYPES 没有');
  if (!Object.prototype.hasOwnProperty.call(pathColl, p)) fail('孤儿', 'SYNC_DSMAP 的 "' + p + '" 不在 STRUCT 里');
  if (!dsSet.has(SYNC_DSMAP[p])) fail('孤儿', 'SYNC_DSMAP["' + p + '"]=' + SYNC_DSMAP[p] + ' 在 SCHEMA 里不存在');
});

// 5.5 DATE_F 必须指向真实存在的日期字段
Object.keys(DATE_F).forEach((ds) => {
  if (!dsSet.has(ds)) return;
  const fields = fieldsOf(ds);
  if (fields.length && fields.indexOf(DATE_F[ds]) < 0) {
    fail('错指', 'DATE_F.' + ds + "='" + DATE_F[ds] + "' 不是该数据集的字段");
  }
});

// 5.6 BACKLINKS：父/子都在 SCHEMA，且外键字段真实存在
Object.keys(BACKLINKS).forEach((parent) => {
  if (!dsSet.has(parent)) return;
  const edges = Array.isArray(BACKLINKS[parent]) ? BACKLINKS[parent] : [];
  edges.forEach((e, i) => {
    if (!e || !e.ds) { fail('反链', 'BACKLINKS.' + parent + '[' + i + '] 缺 ds'); return }
    if (!dsSet.has(e.ds)) { fail('孤儿', 'BACKLINKS.' + parent + ' → ds "' + e.ds + '" 在 SCHEMA 里不存在'); return }
    // 两种外键方向：fk = **子**持字段；ids = **父**持数组（见 BACKLINKS 头注释的三种模式）
    if (e.fk) {
      const f = fieldsOf(e.ds);
      if (f.length && f.indexOf(e.fk) < 0) {
        fail('错指', 'BACKLINKS.' + parent + ' → ' + e.ds + ' 的外键 "' + e.fk + '" 不是子表字段（反链会永远为空）');
      }
    } else if (e.ids) {
      const f = fieldsOf(parent);
      if (f.length && f.indexOf(e.ids) < 0) {
        fail('错指', 'BACKLINKS.' + parent + ' 的数组外键 "' + e.ids + '" 不是父表字段（反链会永远为空）');
      }
    } else if (!e.via) {
      fail('反链', 'BACKLINKS.' + parent + ' → ' + e.ds + ' 既没有 fk/ids 也没有 via');
    }
  });
});

// 5.7 MOBILE_WRITE：字段级白名单必须是真的字段
Object.keys(MOBILE_WRITE).forEach((ds) => {
  if (!dsSet.has(ds)) return;
  const w = MOBILE_WRITE[ds];
  if (w === '*') return;
  if (!Array.isArray(w)) { fail('错值', 'MOBILE_WRITE.' + ds + ' 既不是 * 也不是数组'); return }
  const f = fieldsOf(ds);
  w.forEach((k) => {
    if (k === '_done') return;   // 勾选框的虚拟字段
    if (f.length && f.indexOf(k) < 0) fail('错指', 'MOBILE_WRITE.' + ds + ' 里的 "' + k + '" 不是该数据集的字段');
  });
});

// 5.8 POOL_SCOPE：页面 → 'ds|字段'
const pageIds = new Set(PAGES.map((p) => p && p.id).filter(Boolean));
Object.keys(POOL_SCOPE).forEach((pid) => {
  if (!pageIds.has(pid)) fail('孤儿', 'POOL_SCOPE 的页面 "' + pid + '" 不在 PAGES 里');
  const parts = String(POOL_SCOPE[pid]).split('|');
  if (parts.length !== 2) { fail('错值', 'POOL_SCOPE["' + pid + '"] 必须是 "ds|字段"'); return }
  const [ds, key] = parts;
  if (!dsSet.has(ds)) { fail('孤儿', 'POOL_SCOPE["' + pid + '"] 的 ds "' + ds + '" 在 SCHEMA 里不存在'); return }
  const f = fieldsOf(ds);
  if (f.length && f.indexOf(key) < 0) fail('错指', 'POOL_SCOPE["' + pid + '"] 的字段 "' + key + '" 不是 ' + ds + ' 的字段');
});

// 5.9 字段表自身：每项必须有 key/label，且同一数据集内不得重名（重名 = 后一个静默覆盖前一个）
dsKeys.forEach((ds) => {
  let raw = null;
  try { raw = typeof SCHEMA[ds].fields === 'function' ? SCHEMA[ds].fields() : [] } catch (e) { raw = [] }
  const seen = {};
  (Array.isArray(raw) ? raw : []).forEach((f, i) => {
    if (!f || !f.key) { fail('字段', 'SCHEMA.' + ds + ' 第 ' + i + ' 个字段没有 key'); return }
    if (!f.label) fail('字段', 'SCHEMA.' + ds + '.' + f.key + ' 没有 label（表头/编辑器会显示空）');
    if (seen[f.key]) fail('字段', 'SCHEMA.' + ds + ' 字段重名 "' + f.key + '"（后一个会静默覆盖前一个）');
    seen[f.key] = 1;
  });
});

// 5.10 PAGES 的视图必须挂真实数据集（ds 被删/改名后视图会静默渲染成空表）
PAGES.forEach((p) => {
  if (!p || !Array.isArray(p.views)) return;
  p.views.forEach((v) => {
    if (!v || !v.ds) return;
    if (!dsSet.has(v.ds)) fail('孤儿', '页面 "' + p.id + '" 的视图 "' + v.key + '" 指向不存在的 ds "' + v.ds + '"');
  });
});

// 5.11 字段表求值失败（fields() 抛错）
Object.keys(fieldErr).forEach((ds) => {
  fail('求值', 'SCHEMA.' + ds + '.fields() 抛错：' + fieldErr[ds]);
});

// ---------- 6. 输出 ----------
if (DUMP) {
  console.log('数据集 ' + dsKeys.length + ' 个 · STRUCT 路径 ' + Object.keys(pathDs).length + ' 条 · 页面 ' + pageIds.size + ' 个');
  console.log('TITLE ' + Object.keys(TITLE).length + ' · SECT2 ' + Object.keys(SECT2).length +
    ' · DATE_F ' + Object.keys(DATE_F).length + ' · SYNC ' + Object.keys(SYNC_TYPES).length +
    ' · BACKLINKS ' + Object.keys(BACKLINKS).length + ' · ROLLUPS ' + Object.keys(ROLLUPS).length);
  console.log('数据集：' + dsKeys.join(' '));
}

const byCat = {};
fails.forEach((f) => { byCat[f.cat] = (byCat[f.cat] || 0) + 1 });

if (!fails.length) {
  console.log('  ✓ 数据模型一致：' + dsKeys.length + ' 个数据集 × 10 张登记表，无漏登 / 无孤儿 / 无错指');
  console.log('===== 结果: 通过 · 0 项问题 =====');
  process.exit(0);
}

const MAX = 40;
fails.slice(0, MAX).forEach((f) => console.log('  [FAIL] ' + f.cat + ' · ' + f.msg));
if (fails.length > MAX) console.log('  …另有 ' + (fails.length - MAX) + ' 项（先修上面这些）');
console.log('  分类：' + Object.keys(byCat).map((k) => k + ' ' + byCat[k]).join(' · '));
console.log('===== 结果: 失败 · ' + fails.length + ' 项问题 =====');
process.exit(1);
