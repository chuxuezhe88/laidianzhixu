// _qa/p3_actions.js —— 动作分派的一致性（静态，毫秒级，不起浏览器）
//
// 为什么要有它：`data-act="xxx"` 是模板里手写的字符串，处理器是 dispatchAction 里手写的 if 分支。
//   两边对不上时，表现是**按钮点了没反应**——不报错、不白屏、控制台也干净。
//   P3-A 把分派整块搬成 dispatchAction 并给未知动作留痕之后，这里再加一道静态闸：
//   「模板里出现的每个动作名，必须真有处理器」。
//
// 判定（3 条）：
//   ① 模板里的静态 data-act 字面量，全部有处理器（否则红并列出）
//   ② 处理器数量 ≥ 40（防有人把分派函数整个清空后"恰好"没有不匹配）
//   ③ dispatchAction 里保留了「未知动作留痕」（pushErr('dispatch.unknown'…)）
//
// 退出码：0 通过 / 1 失败。进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src', 'app');

// 拼出全部 app 片源码（注释要剥掉：注释里提到已删除的动作是合法的，不该算活字面量）
let code = '';
fs.readdirSync(SRC).filter((f) => f.endsWith('.js')).forEach((f) => {
  code += fs.readFileSync(path.join(SRC, f), 'utf8') + '\n';
});
const noComment = code
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// ① 模板里的静态动作名
const literals = new Set();
const litRe = /data-act="([a-z][a-z0-9]*)"/g;
let m;
while ((m = litRe.exec(noComment))) literals.add(m[1]);

// ①' 分派里认得的动作名：**只扫 dispatchAction 的函数体**
//   （别处也有 `var a=...; if(a==='retry')` 这种同名局部变量，全库扫会把它们算成处理器）
function fnBody(name) {
  const at = noComment.indexOf('function ' + name + '(');
  if (at < 0) return '';
  const brace = noComment.indexOf('{', at);
  let depth = 0;
  for (let i = brace; i < noComment.length; i++) {
    if (noComment[i] === '{') depth++;
    else if (noComment[i] === '}') { depth--; if (depth === 0) return noComment.slice(brace, i + 1) }
  }
  return '';
}
const dispatchSrc = fnBody('dispatchAction');
const handlers = new Set();
const hRe = /a==='([a-z][a-z0-9]*)'/g;
while ((m = hRe.exec(dispatchSrc))) handlers.add(m[1]);

const unknown = [...literals].filter((x) => !handlers.has(x)).sort();
// 反向（有处理器但模板里没有静态字面量）只提示，不算失败：有些按钮由 JS 动态拼出
const dynamicOnly = [...handlers].filter((x) => !literals.has(x)).sort();

// ③ 未知动作留痕还在
const hasUnknownTrace = /pushErr\('dispatch\.unknown'/.test(code);

const checks = [
  ['① 模板里的 data-act 字面量全部有处理器', unknown.length === 0, unknown],
  ['② 处理器数量 ≥ 40（分派函数没被清空）', handlers.size >= 40, { handlers: handlers.size, literals: literals.size }],
  ['③ 未知动作仍会留痕（pushErr dispatch.unknown）', hasUnknownTrace, null],
];

let bad = 0;
for (const [name, pass, extra] of checks) {
  if (!pass) bad++;
  console.log((pass ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + JSON.stringify(extra) : ''));
}
console.log('  统计：字面量 ' + literals.size + ' 个 · 处理器 ' + handlers.size + ' 个' +
  (dynamicOnly.length ? ' · 仅动态出现：' + dynamicOnly.join(',') : ''));
console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
process.exit(bad ? 1 : 0);
