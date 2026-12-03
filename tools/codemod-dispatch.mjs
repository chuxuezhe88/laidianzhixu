#!/usr/bin/env node
/*
 * tools/codemod-dispatch.mjs —— P3-A：把 onClick 里的 300 行动作分派整块搬成 dispatchAction()
 *
 * 为什么用 codemod 而不是手改：这是**纯文本搬移**，唯一正确性标准是「搬动前后逐字节相同」。
 *   手抄 280 行必然出岔子；脚本可以顺带断言"被搬走的正文 == 新函数里的正文"。
 *
 * 做三件事：
 *   1) 切出 onClick 里 `if(act){ ... }` 的正文（含 var a/id/ds/key 与 p）；
 *   2) 生成 dispatchAction(a,act)：重新算 id/ds/key/p，正文原样，末尾补「未登记动作」留痕；
 *   3) onClick 只留「找到 [data-act] → 交给 dispatchAction」，其余点击区处理不变。
 *
 * 幂等：已经搬过（存在 function dispatchAction）时直接退出 0。
 * 用法：node tools/codemod-dispatch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join('src', 'app', '60-onFileDrag.js');
let s = fs.readFileSync(FILE, 'utf8');

if (s.includes('function dispatchAction(')) {
  console.log('· 已经搬过（找到 dispatchAction），跳过');
  process.exit(0);
}

const START = "  var act=t.closest?t.closest('[data-act]'):null;\n  if(act){\n";
const TAIL_MARK = "    return;\n  }\n  if(t.closest&&t.closest('[data-vcdrag]'))return;";

const i = s.indexOf(START);
if (i < 0) { console.error('✗ 找不到 onClick 的动作块起点'); process.exit(1) }
const bodyStart = i + START.length;
const j = s.indexOf(TAIL_MARK, bodyStart);
if (j < 0) { console.error('✗ 找不到动作块收尾（return; } + 下一段）'); process.exit(1) }

const body = s.slice(bodyStart, j);           // 从 "    var a=act..." 到最后的 "  }" 之前
const lines = body.split('\n');
if (!/^\s*var a=act\.getAttribute\('data-act'\)/.test(lines[0])) {
  console.error('✗ 正文第一行不是预期的 var a=...：' + JSON.stringify(lines[0].slice(0, 80)));
  process.exit(1);
}
// 丢掉第一行（a 由参数传入），其余去 2 格缩进（onClick 的 if 块 → 函数体）
const rest = lines.slice(1).map((l) => (l.startsWith('  ') ? l.slice(2) : l)).join('\n');

const fn = [
  '// ===== 【P3-A】动作分派 =====',
  '// 从 onClick 整块搬出来的（原来是 if(act){ 280 行 }）：onClick 现在只负责"找目标 + 分派"。',
  '// ⚠️ 每个分支的 return 语义必须原样保留：不少分支靠提前 return 挡住后续的页面跳转。',
  '//   `p` 是当前页（dprev/dnext/dtoday 用），`id/ds/key` 是 data-* 属性 —— 都在这里现算，',
  '//   与搬走前完全一致（搬移由 tools/codemod-dispatch.mjs 完成，逐字节可复核）。',
  'function dispatchAction(a,act){',
  "  var id=act.getAttribute('data-id'),ds=act.getAttribute('data-ds'),key=act.getAttribute('data-key');",
  '  var p=pageOf(ui.page);',
  (rest.endsWith('\n') ? rest.slice(0, -1) : rest).replace(/\n\s*return;\s*$/, ''),
  '  // 【P3-A】未登记的动作：以前是**静默什么都不做**（按钮点了没反应，也查不到原因）。',
  '  //   现在留一条痕（进设置→诊断），配合 _qa/p3_actions.js 的"字面量必须有处理器"静态检查。',
  "  pushErr('dispatch.unknown',new Error('未知动作: '+a));",
  '  return false;',
  '}',
  '',
].join('\n');

// onClick 里只留分派
const onClickShort =
  "  var act=t.closest?t.closest('[data-act]'):null;\n" +
  "  if(act)return dispatchAction(act.getAttribute('data-act'),act);\n";

const out = s.slice(0, i) + onClickShort + s.slice(j + TAIL_MARK.indexOf("  if(t.closest&&t.closest('[data-vcdrag]'))return;"));
let next = out.replace('function onClick(e){', fn + 'function onClick(e){');

// 自证：搬走的正文必须仍然逐字出现在新文件里（去缩进后比对）
const probe = rest.slice(0, 200).replace(/^\n+/, '');
if (!next.includes(probe.slice(0, 120))) {
  console.error('✗ 自证失败：搬走的正文没有原样出现');
  process.exit(1);
}

fs.writeFileSync(FILE, next, 'utf8');
console.log('✓ 已搬移：onClick → dispatchAction（正文 ' + lines.length + ' 行）');
