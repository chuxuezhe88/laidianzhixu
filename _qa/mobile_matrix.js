// _qa/mobile_matrix.js —— 生成《手机端开发文档》里的机器块
//
// 为什么需要它：
//   手机端相关结论散在 CSS 与十几个函数里，人写的表格必然漂移（PRD 里连已删除的 memo 都还留着）。
//   所以现状部分**不让手写**：脚本从源码解析出来，人只写判断与建议。
//
// 运行方式：
//   node _qa/mobile_matrix.js            # 默认 check：只比对，不写盘（进门禁用这个）
//   node _qa/mobile_matrix.js --write    # 落盘：只替换 @gen 块内内容
//
// 安全边界：
//   1) 每个 @gen:<id>:begin / :end 在全文必须恰好出现一次，否则 exit 1，不猜不修；
//   2) 只替换两标签之间的内容，块外字节不动；
//   3) 写盘前自检「去掉所有 @gen 块后，新旧文本必须完全相同」，不等则拒绝；
//   4) 若 @gen: 出现在 @human 区，拒跑（防止人把输出粘进人区后被二次覆盖）。

'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const DOC = path.join(ROOT, 'docs', '手机端开发文档.md');

const html = fs.readFileSync(APP, 'utf8');

// ---------------------------------------------------------------------------
// 一、切片区
// ---------------------------------------------------------------------------
function sliceBetween(startMark, endMark) {
  const i = html.indexOf(startMark);
  if (i < 0) return '';
  const j = html.indexOf(endMark, i + startMark.length);
  if (j < 0) return html.slice(i);
  return html.slice(i, j);
}
const schemaSrc = sliceBetween('var SCHEMA=', 'var PAGES=');
const pagesSrc = sliceBetween('var PAGES=', 'var GROUPS=');
const styleSrc = sliceBetween('<style>', '</style>');

// ---------------------------------------------------------------------------
// 二、取对象字面量（跳过注释与字符串，花括号配平）
// ---------------------------------------------------------------------------
function stripComments(src) {
  let out = '', i = 0, q = null;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (q) {
      out += c;
      if (c === '\\') { out += n || ''; i += 2; continue; }
      if (c === q) q = null;
      i++; continue;
    }
    if (c === '"' || c === "'") { q = c; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return out;
}
function objBody(text, openIdx) {
  let d = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '{') d++;
    else if (text[i] === '}') { d--; if (d === 0) return text.slice(openIdx + 1, i); }
  }
  return text.slice(openIdx + 1);
}
function topKeys(name) {
  const at = html.indexOf('var ' + name + '={');
  if (at < 0) return [];
  const body = stripComments(objBody(html, html.indexOf('{', at)));
  const keys = [];
  let d = 0, cur = '', q = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) { cur += c; if (c === '\\') { cur += body[++i] || ''; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if ('{[('.indexOf(c) >= 0) d++;
    else if ('}])'.indexOf(c) >= 0) d--;
    if (c === ',' && d === 0) { const m = cur.match(/^\s*([a-zA-Z][a-zA-Z0-9]*)\s*:/); if (m) keys.push(m[1]); cur = ''; continue; }
    cur += c;
  }
  const m = cur.match(/^\s*([a-zA-Z][a-zA-Z0-9]*)\s*:/);
  if (m) keys.push(m[1]);
  return keys;
}

// ---------------------------------------------------------------------------
// 三、数据集（SCHEMA 一级键 + 字段数）
// ---------------------------------------------------------------------------
const DS = [];
{
  const clean = stripComments(schemaSrc);
  const re = /^([a-z][a-zA-Z]*):\{label:'([^']*)'/gm;
  let m;
  while ((m = re.exec(clean))) {
    // 该 ds 块的字段数：从 `{label:` 起配平
    const openIdx = clean.indexOf('{', m.index);
    const body = objBody(clean, openIdx);
    const fields = (body.match(/\{key:'/g) || []).length;
    DS.push({ ds: m[1], label: m[2], fields: fields });
  }
}

// ---------------------------------------------------------------------------
// 四、页面与视图
//   视图定义可能跨行（taskdue 等），所以从 `{key:'` 起做花括号配平再取属性。
// ---------------------------------------------------------------------------
const PAGES = [];
{
  const clean = stripComments(pagesSrc);
  // 页：`{id:'xxx',label:'…'`
  const pageRe = /\{id:'([a-z]+)',label:'([^']*)'/g;
  const pagePos = [];
  let pm;
  while ((pm = pageRe.exec(clean))) pagePos.push({ id: pm[1], label: pm[2], at: pm.index });
  // 视图：`{key:'…',label:'…',type:'…'`
  // 【v85】key 现在带页前缀（lib_tbl / tsk_cal），下划线必须进字符类，否则视图数会被少算。
  const viewRe = /\{key:'([a-zA-Z0-9_]+)',label:'([^']*)',type:'([a-zA-Z0-9_]+)'/g;
  let vm;
  while ((vm = viewRe.exec(clean))) {
    const body = objBody(clean, vm.index);
    // 归属页：最后一个在视图之前的 page
    let owner = null;
    for (let k = 0; k < pagePos.length; k++) if (pagePos[k].at < vm.index) owner = pagePos[k];
    const dsM = body.match(/ds:'([a-zA-Z]+)'/);
    const colsM = body.match(/cols:\[([^\]]*)\]/);
    const cols = colsM ? (colsM[1].match(/'/g) || []).length / 2 : 0;
    const extraM = body.match(/extra:\[/);
    PAGES.push({
      page: owner ? owner.id : '?',
      pageLabel: owner ? owner.label : '?',
      key: vm[1], label: vm[2], type: vm[3],
      ds: dsM ? dsM[1] : '',
      cols: cols,
      extra: extraM ? 1 : 0,
      hasCheck: /check:true/.test(body),
      hasSub: /subrows:/.test(body)
    });
  }
}

// ---------------------------------------------------------------------------
// 五、手机写权限
// ---------------------------------------------------------------------------
const MW = topKeys('MOBILE_WRITE');
const MC = topKeys('MOBILE_CREATE');
function writeCell(ds, fieldCount) {
  if (MW.indexOf(ds) < 0) return 'no';
  // 取原值：`*` 还是数组
  const at = html.indexOf('var MOBILE_WRITE={');
  const body = stripComments(objBody(html, html.indexOf('{', at)));
  // ⚠️ 值带引号：全字段是 `'*'`（不是裸 `*`），数组是 `['a','b']`。上一版漏了引号，
  //   导致 action/entry 被判成「不可写」而 MOBILE_CREATE 却是 yes —— 自相矛盾且很隐蔽。
  const re = new RegExp('(?:^|[,\\n])\\s*' + ds + "\\s*:\\s*('\\*'|\\[[^\\]]*\\])");
  const m = body.match(re);
  if (!m) return 'no';
  if (m[1] === "'*'") return 'yes';
  const n = (m[1].match(/'/g) || []).length / 2;
  return '部分 ' + n + '/' + fieldCount;
}

// ---------------------------------------------------------------------------
// 六、窄屏风险（规则化，不靠人眼）
//   390 是常见手机逻辑宽；表格 .nt-col 最小 206px（CSS 实测）也在这里用到。
// ---------------------------------------------------------------------------
const MIN_COL_W = 206;
function riskOf(v) {
  if (!v.ds) return '—';
  if (v.type === 'table' || v.type === 'group') {
    const total = 2 + v.cols + v.extra + 1;   // 勾选+名称 / 列 / 扩展列 / 行操作
    if (!v.cols) return '信息缺失（只剩名称）';
    if (total > 5) return '横滚（' + total + ' 列）';
    return '可容（' + total + ' 列）';
  }
  if (v.type === 'board') {
    const lvl = DS.filter(function (d) { return d.ds === v.ds; }).length; // 仅用于占位
    return '多列横滑（列宽 206px，390 约 1.7 列）';
  }
  if (v.type === 'calendar') return '格子过小（390/7≈47px）';
  if (v.type === 'timeline') return '横向时间轴（窄屏需改纵向）';
  return '待评估';
}

// ---------------------------------------------------------------------------
// 七、生成三段 Markdown
// ---------------------------------------------------------------------------
function genMatrix() {
  const lines = [];
  lines.push('| 数据集 | 名称 | 手机可写 | 手机可建 | 入口（页面/视图） | 默认形态 | 窄屏风险 |');
  lines.push('|---|---|---|---|---|---|---|');
  DS.forEach(function (d) {
    const views = PAGES.filter(function (v) { return v.ds === d.ds; });
    const first = views[0];
    const entry = first ? (first.page + ' / ' + first.key + (views.length > 1 ? '（共 ' + views.length + ' 处）' : '')) : '**无入口**';
    lines.push('| `' + d.ds + '` | ' + d.label + ' | ' + writeCell(d.ds, d.fields) +
      ' | ' + (MC.indexOf(d.ds) >= 0 ? 'yes' : 'no') + ' | ' + entry +
      ' | ' + (first ? first.type : '—') + ' | ' + (first ? riskOf(first) : '—') + ' |');
  });
  return lines.join('\n');
}

function genCoverage() {
  const byPage = {};
  PAGES.forEach(function (v) {
    if (!byPage[v.page]) byPage[v.page] = { label: v.pageLabel, views: [] };
    byPage[v.page].views.push(v);
  });
  const lines = [];
  lines.push('| 页面 | 名称 | 视图数 | 形态分布 | 高风险视图 |');
  lines.push('|---|---|---|---|---|');
  Object.keys(byPage).forEach(function (pid) {
    const p = byPage[pid];
    const types = {};
    let bad = 0, badList = [];
    p.views.forEach(function (v) {
      types[v.type] = (types[v.type] || 0) + 1;
      const r = riskOf(v);
      if (/横滚|多列|格子过小|信息缺失|横向/.test(r)) { bad++; badList.push(v.key); }
    });
    const dist = Object.keys(types).map(function (t) { return t + '×' + types[t]; }).join(' · ');
    lines.push('| ' + pid + ' | ' + p.label + ' | ' + p.views.length + ' | ' + dist +
      ' | ' + (bad ? bad + '（' + badList.join('、') + '）' : '0') + ' |');
  });
  return lines.join('\n');
}

function genSnapshot() {
  const bps = [];
  const re = /@media\s*\(max-width:\s*(\d+)px\)/g;
  let m;
  while ((m = re.exec(styleSrc))) if (bps.indexOf(m[1]) < 0) bps.push(m[1]);
  const mob = html.match(/function mobileViewOn\(\)\{return window\.innerWidth<=(\d+)\}/);
  const navH = styleSrc.match(/\.nav-link\{[^}]*height:(\d+)px/);
  const tbFs = styleSrc.match(/\.nt-tb\{[^}]*font-size:(\d+)px/);
  const hoverPatch = /@media\s*\(hover:\s*none\)/.test(styleSrc);
  const touchAction = (html.match(/touch-action/g) || []).length;
  const touchHandlers = (html.match(/addEventListener\('touch/g) || []).length;
  const rows = [
    ['CSS 宽度断点', bps.length ? bps.map(function (x) { return x + 'px'; }).join(' / ') : '未识别'],
    ['JS 手机判定阈值', mob ? mob[1] + 'px' : '未识别'],
    ['侧栏条目高度', navH ? navH[1] + 'px' + (Number(navH[1]) < 44 ? '（<44 触控下限）' : '') : '未识别'],
    ['工具按钮字号', tbFs ? tbFs[1] + 'px' : '未识别'],
    ['hover:none 补丁', hoverPatch ? '有' : '无'],
    ['touch-action 声明数', String(touchAction)],
    ['touch 事件监听数', String(touchHandlers)]
  ];
  const lines = ['| 探测项 | 实测值 |', '|---|---|'];
  rows.forEach(function (r) { lines.push('| ' + r[0] + ' | ' + r[1] + ' |'); });
  return lines.join('\n');
}

const BLOCKS = { matrix: genMatrix(), coverage: genCoverage(), snapshot: genSnapshot() };

// ---------------------------------------------------------------------------
// 八、写回 / 校验
// ---------------------------------------------------------------------------
function stripGen(text) {
  return text.replace(/<!-- @gen:[a-z]+:begin[^>]*-->[\s\S]*?<!-- @gen:[a-z]+:end -->/g, '<!-- @gen:stripped -->');
}
function replaceBlock(text, id, body) {
  const beginRe = new RegExp('<!-- @gen:' + id + ':begin[^>]*-->');
  const endTag = '<!-- @gen:' + id + ':end -->';
  const bm = text.match(new RegExp('@gen:' + id + ':begin', 'g'));
  const em = text.match(new RegExp('@gen:' + id + ':end', 'g'));
  if (!bm || bm.length !== 1 || !em || em.length !== 1) {
    console.error('✗ 标记异常：@gen:' + id + ' begin=' + (bm ? bm.length : 0) + ' end=' + (em ? em.length : 0) + '（必须各 1 次）');
    process.exit(1);
  }
  const b = text.match(beginRe);
  const i = b.index + b[0].length;
  const j = text.indexOf(endTag, i);
  if (j < 0) { console.error('✗ @gen:' + id + ':end 在 begin 之后找不到'); process.exit(1); }
  return text.slice(0, i) + '\n' + body + '\n' + text.slice(j);
}

if (!fs.existsSync(DOC)) {
  console.error('✗ 文档不存在：' + DOC + '\n  先创建骨架（含 @gen 标记）再运行。');
  process.exit(1);
}
const doc = fs.readFileSync(DOC, 'utf8');

// 人区不得出现 @gen（防止粘错位置后被覆盖）
//   ⚠️ 人区 = 从 `<!-- @human:x -->` 起，到**下一个任意 @ 标记**或文末为止。
//   不能简单取「第一个 @human 之后的全部文本」—— 那会把后面的 @gen 块也算进人区，永远误报。
{
  const re = /<!-- @human:([a-z]+) -->([\s\S]*?)(?=<!-- @(?:gen|human):|$)/g;
  let m;
  while ((m = re.exec(doc))) {
    if (m[2].indexOf('@gen:') >= 0) {
      console.error('✗ @human:' + m[1] + ' 区里出现 @gen:，拒绝运行（生成内容请留在 @gen 块内）');
      process.exit(1);
    }
  }
}

let next = doc;
Object.keys(BLOCKS).forEach(function (id) { next = replaceBlock(next, id, BLOCKS[id]); });

// 块外必须逐字节不变
if (stripGen(next) !== stripGen(doc)) {
  console.error('✗ 自检失败：替换后块外内容发生变化，拒绝写盘');
  process.exit(1);
}

const write = process.argv.indexOf('--write') >= 0;
if (next === doc) {
  console.log('===== 结果: 1 通过 / 0 失败 =====');
  console.log('  [PASS] 矩阵与文档一致（' + DS.length + ' 个数据集 / ' + PAGES.length + ' 个视图）');
  process.exit(0);
}
if (!write) {
  const a = doc.split('\n'), b = next.split('\n');
  let k = 0;
  while (k < a.length && a[k] === b[k]) k++;
  console.log('===== 结果: 0 通过 / 1 失败 =====');
  console.log('  [FAIL] 文档里的 @gen 块与代码不一致，首个差异在第 ' + (k + 1) + ' 行：');
  console.log('        文档: ' + (a[k] || '').slice(0, 120));
  console.log('        应为: ' + (b[k] || '').slice(0, 120));
  console.log('  处理：node _qa/mobile_matrix.js --write');
  process.exit(1);
}
fs.writeFileSync(DOC, next, 'utf8');
console.log('✓ 已写入 ' + DOC + '（' + DS.length + ' 个数据集 / ' + PAGES.length + ' 个视图）');
