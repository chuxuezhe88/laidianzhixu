#!/usr/bin/env node
// tools/check-native.mjs —— 原生外壳与页面快照的契约检查（v105）
//
// 为什么需要它：页面（JS）与两端原生壳是**各自独立演进**的，唯一约定是「快照里有哪些卡」。
//   v94 删记账、v97 删作息、v100 删倒数纪念日 之后，页面侧早就不再发这三张卡的快照，
//   但 Android/Harmony 的注册表、Provider、布局、卡片源码一直留在原地 ——
//   用户仍能从桌面添加它们，加出来永远是一张空卡。这属于「不报错、静默失效」，
//   build --check 只保证四份产物字节一致，管不到原生注册表。
//
// 检查项（全部只读，退出码 0/1）：
//   ① JS 快照生产者：src/app/75-wstr.js 里的 `snap.X =` 集合
//   ② Android：Manifest 注册的 receiver ↔ WidgetKind 枚举 ↔ 布局/描述/Provider 文件 全部对账
//   ③ Harmony：form_config.json 的卡片 ↔ 卡片源文件 ↔ 生产者键 对账，且无孤儿卡片
//   ④ 已删模块残留：Billing/Routine/Countdown 的类名、资源名、卡片文件名必须零引用
//
// 用法：node tools/check-native.mjs [--quiet]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUIET = process.argv.includes('--quiet');
const read = (p) => fs.readFileSync(p, 'utf8');
const rel = (p) => p.replace(ROOT + path.sep, '').replace(/\\/g, '/');

const ok = [];
const bad = [];
function check(name, cond, note) {
  const item = name + (note ? '  (' + note + ')' : '');
  if (cond) ok.push(item); else bad.push(item);
  if (!QUIET) console.log((cond ? '[PASS] ' : '[FAIL] ') + item);
}

// ---------- ① 生产者 ----------
const snapSrc = read(path.join(ROOT, 'src/app/75-wstr.js'));
const producers = [...snapSrc.matchAll(/snap\.([A-Za-z_]\w*)\s*=/g)].map((m) => m[1]);
const pset = new Set(producers);
check('JS 快照只发 today 一张卡', producers.length === 1 && pset.has('today'), producers.join(',') || '无');

// ---------- ② Android ----------
const AND = 'native/android/app/src/main';
const man = read(path.join(ROOT, AND, 'AndroidManifest.xml'));
const receivers = [...man.matchAll(/android:name="\.(\w+)WidgetProvider"/g)].map((m) => m[1]);
const cardKt = read(path.join(ROOT, AND, 'java/com/xiren/worklife/WidgetCard.kt'));
const kinds = [...cardKt.matchAll(/^\s*([A-Z][A-Z0-9_]*)\(R\.layout\.widget_(\w+),\s*"([^"]*)",\s*(\d+)/gm)]
  .map((m) => ({ kind: m[1], layout: 'widget_' + m[2], page: m[3], requestCode: Number(m[4]) }));

check('Android：Manifest 注册 ↔ WidgetKind 枚举一一对应',
  receivers.length === kinds.length &&
  receivers.map((r) => r.toLowerCase()).sort().join(',') === kinds.map((k) => k.kind.toLowerCase()).sort().join(','),
  '注册 ' + (receivers.join(',') || '无') + ' / 枚举 ' + (kinds.map((k) => k.kind).join(',') || '无'));

const missing = kinds.filter((k) => {
  const cap = k.kind.charAt(0) + k.kind.slice(1).toLowerCase();
  const provider = path.join(ROOT, AND, 'java/com/xiren/worklife/' + cap + 'WidgetProvider.kt');
  const layout = path.join(ROOT, AND, 'res/layout/' + k.layout + '.xml');
  const info = path.join(ROOT, AND, 'res/xml/' + k.layout + '_info.xml');
  return !fs.existsSync(provider) || !fs.existsSync(layout) || !fs.existsSync(info);
}).map((k) => k.kind);
check('Android：每张卡都有 Provider / 布局 / appwidget 描述文件', missing.length === 0, missing.join(',') || '齐全');

const noProducer = kinds.filter((k) => !pset.has(k.kind.toLowerCase())).map((k) => k.kind);
check('Android：每张注册卡都有 JS 生产者', noProducer.length === 0, noProducer.join(',') || '齐全');

const layoutDir = path.join(ROOT, AND, 'res/layout');
const layoutFiles = fs.readdirSync(layoutDir).filter((f) => /^widget_.*\.xml$/.test(f))
  .map((f) => 'widget_' + f.slice(7, -4));
const orphanLayouts = layoutFiles.filter((l) => !kinds.some((k) => k.layout === l));
check('Android：没有注册表之外的孤儿布局', orphanLayouts.length === 0, orphanLayouts.join(',') || '无');

// ---------- ③ Harmony ----------
const HAR = 'native/harmony/entry/src/main';
const formCfg = JSON.parse(read(path.join(ROOT, HAR, 'resources/base/profile/form_config.json')));
const forms = Array.isArray(formCfg.forms) ? formCfg.forms : [];
const hKeys = forms.map((f) => String(f.name || '').replace(/Card$/, '').toLowerCase());
check('Harmony：卡片名能解析出快照键', hKeys.every((k) => /^[a-z][a-z0-9_]*$/.test(k)), hKeys.join(','));
check('Harmony：每张卡都有 JS 生产者', hKeys.every((k) => pset.has(k)), hKeys.filter((k) => !pset.has(k)).join(',') || '齐全');

const missingForms = forms.filter((f) => {
  const src = String(f.src || '').replace(/^\.\//, '');
  return !src || !fs.existsSync(path.join(ROOT, HAR, src));
}).map((f) => f.name);
check('Harmony：form_config 的 src 都真实存在', missingForms.length === 0, missingForms.join(',') || '齐全');

const cardDir = path.join(ROOT, HAR, 'ets/widget/pages');
const cardFiles = fs.existsSync(cardDir)
  ? fs.readdirSync(cardDir).filter((f) => /Card\.ets$/.test(f)).map((f) => f.replace(/\.ets$/, ''))
  : [];
const registered = new Set(forms.map((f) => String(f.name || '').toLowerCase()));
const orphanCards = cardFiles.filter((n) => !registered.has(n.toLowerCase()));
check('Harmony：没有注册表之外的孤儿卡片', orphanCards.length === 0, orphanCards.join(',') || '无');

// ---------- ④ 已删模块残留 ----------
const STALE = /BillingWidgetProvider|RoutineWidgetProvider|CountdownWidgetProvider|widget_billing|widget_routine|widget_countdown|BillingCard\.ets|RoutineCard\.ets|CountdownCard\.ets/;
const SCAN = [path.join(ROOT, AND), path.join(ROOT, HAR)];
const hits = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['build', '.gradle', 'oh_modules', '.cxx'].includes(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (/\.(kt|java|xml|json|ets|ts)$/.test(ent.name)) {
      const text = read(p);
      if (STALE.test(text)) hits.push(rel(p));
    }
  }
}
for (const d of SCAN) if (fs.existsSync(d)) walk(d);
check('原生侧（Android/Harmony）已删模块零残留', hits.length === 0, hits.slice(0, 4).join(',') || '无');

// ---------- 汇总 ----------
const total = ok.length + bad.length;
console.log('\n===== check-native: ' + ok.length + ' 通过 / ' + bad.length + ' 失败（共 ' + total + ' 项）=====');
if (bad.length) {
  console.log('未通过：');
  for (const b of bad) console.log('  · ' + b);
  process.exit(1);
}
