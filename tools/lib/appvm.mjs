/*
 * tools/lib/appvm.mjs —— 把单文件应用"跑"进 node 的唯一入口
 *
 * 为什么需要它：全站逻辑在一个 IIFE 里（593 个函数同一个作用域），node 直接 import 不到。
 *   而最需要单测的恰恰是里面那些**纯函数**：parseCents / syncMerge / normalize / 日期换算。
 *
 * 做法（与 tools/gen-schema.mjs 同源，抽出来共用）：
 *   1) 按 src/manifest.json 顺序拼出 app 片；
 *   2) 在 IIFE 收口 `})();` 之前注入 `__EXPORT({...})` —— 此时所有常量与函数都已就位；
 *   3) 用 node:vm 跑起来，DOM / localStorage / 浏览器 API 全部给桩；
 *   4) 返回真实对象。
 *
 * ⚠️ 这里**不搬代码**：函数仍在 src/app 里。搬动归属应该跟打包器（P2-A）一起做，
 *    否则会出现「shim 与真实现双份」的漂移，那种 bug 比不测试更贵。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

// 需要取出来的东西：表（供一致性校验）+ 纯函数（供单测）
export const WANT = [
  // 表
  'SCHEMA', 'STRUCT', 'TITLE', 'TITLEFN', 'SECT2', 'DATE_F', 'SYNC_TYPES', 'SYNC_DSMAP',
  'MOBILE_WRITE', 'POOL_SCOPE', 'BACKLINKS', 'ROLLUPS', 'PAGES', 'LABELERS',
  // 金额
  'parseCents', 'fmtCents',
  // 规整
  'normalize', 'normalizeReport', 'emptyData',
  // 同步合并
  'syncMerge', 'syncMergeList', 'syncIndex', 'syncNewer', 'syncCopy', 'syncEq',
  // 日期
  'ymd', 'addDays', 'parseDay', 'todayStr', 'weekStartOf', 'weekKey', 'weekStart', 'isStatutoryWorkday',
  // 杂项纯函数
  'uid', 'linkMatch', 'findById', 'recTitle', 'pct1',
];

function makeStubs() {
  const store = new Map();
  const el = () => ({
    style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false } },
    setAttribute() {}, getAttribute() { return null }, appendChild() {}, removeChild() {},
    addEventListener() {}, focus() {}, click() {}, querySelector() { return null },
    querySelectorAll() { return [] }, closest() { return null }, innerHTML: '', textContent: '',
  });
  const sandbox = {
    __EXPORT: null,
    console: { log() {}, warn() {}, error() {} },
    window: {
      matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {}, removeEventListener() {} }),
      addEventListener() {}, removeEventListener() {}, location: { protocol: 'file:', search: '' },
      setTimeout() {}, clearTimeout() {},
    },
    document: {
      addEventListener() {}, removeEventListener() {},
      querySelector() { return null }, querySelectorAll() { return [] },
      getElementById() { return null }, createElement: el, createTextNode: el,
      documentElement: { setAttribute() {}, getAttribute() { return null } },
      body: el(), head: el(),
    },
    localStorage: {
      getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
      setItem: (k, v) => { store.set(String(k), String(v)) },
      removeItem: (k) => { store.delete(String(k)) },
      key: (i) => Array.from(store.keys())[i] || null,
      get length() { return store.size },
    },
    navigator: { userAgent: 'node', language: 'zh-CN', clipboard: null },
    location: { protocol: 'file:', search: '', href: 'file:///x', reload() {} },
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0,
    Blob: function () {}, URL: { createObjectURL: () => '', revokeObjectURL() {} },
    indexedDB: null,
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox.window;
  sandbox.window.document = sandbox.document;
  return sandbox;
}

/**
 * 把应用跑起来并取回 WANT 里的东西。
 * @param {string[]} [extra] 额外要导出的符号名（函数声明或常量）
 * @returns {Record<string, any>}
 */
export function loadApp(extra = []) {
  const manPath = path.join(ROOT, 'src', 'manifest.json');
  const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
  const appFiles = man.files.filter((f) => f.endsWith('.js'));
  let js = appFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');

  const TAIL = '})();';
  const at = js.lastIndexOf(TAIL);
  if (at < 0) throw new Error('找不到 IIFE 收口 ' + TAIL + '（源码结构变了）');

  const names = Array.from(new Set(WANT.concat(extra).filter(Boolean)));
  const inject = ';try{data=emptyData()}catch(e){};__EXPORT({' +
    names.map((k) => k + ':(typeof ' + k + '=="undefined"?null:' + k + ')').join(',') + '});';
  js = js.slice(0, at) + inject + js.slice(at);

  const sandbox = makeStubs();
  let captured = null;
  sandbox.__EXPORT = (o) => { captured = o };

  vm.createContext(sandbox);
  vm.runInContext(js, sandbox, { timeout: 20000, filename: 'app.js' });

  if (!captured) throw new Error('导出为空（__EXPORT 没有被调用）');
  return captured;
}

export const ROOT_DIR = ROOT;
