// _qa/sandbox_static.js —— 【2026-10-31·内嵌预览兜底】Node 侧行为级补充测试
// 为什么需要它（不是重复 data.js 的 T16）：
//   data.js 的 T16 分两类，各有盲区：
//     ① 源码正则（T16.7/16.8/16.11/…）：只能证明「代码长这样」，证明不了「跑起来是这样」；
//     ② 把 fsErrInfo 用 new Function 单独编译再调（T16.3/16.3b/16.4/16.5）：
//        编译时 inSandbox 不存在 → 函数内部 `typeof inSandbox==='function'` 为假 →
//        inFrame 恒为 true → **任何 SecurityError 都会被判成 sandbox**。
//        于是 T16.3b（“Cross origin 文案也 → sandbox”）在去掉 /cross.?origin/i 之后
//        照样通过 —— 它是一条测不出东西的假断言（等价变异体逃逸，已实跑证实）。
// 本文件用「显式绑定依赖 + 真调用」补上这块：
//   · fsErrInfo 分别绑定 inSandbox=false / true 两种口径，验证 /cross.?origin/i 与
//     inFrame 兜底各自的**可观察作用域**；
//   · jsonPanelBodyHTML 真拼 HTML，验证 esc() 真的挡住了 </textarea> 与 <img onerror>；
//   · fsErrRoute 真跑三个分支（abort 静默 / sandbox 开面板 / other 中文提示）；
//   · jsonLoadText 真跑解析失败分支，验证不清空数据、不关面板；
//   · inSandbox 用假 window 验证 self===top 时为假、抛错时为真。
// 用法：node _qa/sandbox_static.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const s = fs.readFileSync(APP, 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra))) }
}
// 抽函数源码：用**花括号配平**而不是 `\}\s*$` 之类的行尾正则。
// 为什么换掉旧实现（旧：/function X(...)\{[\s\S]*?\n\}/）：它假设「函数体最后一个 } 一定顶格
// 且前一行是换行」。一旦某次改动把函数压成单行（我自己的变异 D11/D14 就这样），正则就会
// 一路吃穿到后面的下一个 `\n}`，拼出一个语法都不成立的函数 —— 本轮 D14 就崩在这上面。
// 崩掉还算显性；更危险的同族问题（注释喂饱正则）是假绿。
// 注：字符串里成对出现的 {} 不影响配平；只有字符串里**不配平**的花括号会误判，本项目没有。
function body(fnName) {
  const start = s.indexOf('function ' + fnName + '(');
  if (start < 0) throw new Error('抽不到函数：' + fnName);
  let depth = 0;
  for (let i = s.indexOf('{', start); i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') { depth--; if (depth === 0) return s.slice(start, i + 1) }
  }
  throw new Error('函数体不闭合：' + fnName);
}
const FS_ERR = body('fsErrInfo');
const FS_ROUTE = body('fsErrRoute');
const BODY_HTML = body('jsonPanelBodyHTML');
const LOAD_TEXT = body('jsonLoadText');
const IN_SANDBOX = body('inSandbox');
const escSrc = s.match(/function esc\(s\)\{[^\n]*\n?/)[0];
const esc = new Function('return (' + escSrc.replace(/^function esc/, 'function ') + ')')();

const SANDBOX_MSG = "Failed to execute 'showSaveFilePicker' on 'Window': Sandboxed documents aren't allowed to show a file picker.";
const CROSS_MSG = "Failed to execute 'showSaveFilePicker' on 'Window': Cross origin sub frames aren't allowed to show a file picker.";
const GESTURE_MSG = 'Must be handling a user gesture to show a file picker.';

// 编译 fsErrInfo 并绑定一个确定的 inSandbox（这才是「顶层窗口 / 子框架」两个口径的真身）
function fsErrInfo(inFrame) {
  return new Function('inSandbox', 'return (' + FS_ERR + ')')(function () { return inFrame; });
}

console.log('===== 1. fsErrInfo：/cross.?origin/i 与 inFrame 兜底各自的作用域 =====');
(function () {
  const top = fsErrInfo(false);   // 顶层窗口：inSandbox()===false
  const sub = fsErrInfo(true);    // 子框架：inSandbox()===true

  ok('1.1 顶层窗口 + Sandboxed 文案 → sandbox（靠 /sandbox/i 正则）', top({ name: 'SecurityError', message: SANDBOX_MSG }).kind === 'sandbox');
  ok('1.2 顶层窗口 + Cross origin 文案 → sandbox（靠 /cross.?origin/i 正则，唯一的作用点）',
    top({ name: 'SecurityError', message: CROSS_MSG }).kind === 'sandbox',
    top({ name: 'SecurityError', message: CROSS_MSG }).kind);
  ok('1.3 子框架 + Cross origin 文案 → sandbox（此时 inFrame 兜底也能接住，正则可有可无）',
    sub({ name: 'SecurityError', message: CROSS_MSG }).kind === 'sandbox');
  ok('1.4 [关键·防误判] 顶层窗口 + 无关键词 SecurityError（无用户手势）→ other，不许当沙箱',
    top({ name: 'SecurityError', message: GESTURE_MSG }).kind === 'other',
    top({ name: 'SecurityError', message: GESTURE_MSG }).kind);
  ok('1.5 [关键·防误判] 顶层窗口 + 无关键词 SecurityError 的提示保留原始 message',
    /user gesture/.test(top({ name: 'SecurityError', message: GESTURE_MSG }).msg));
  ok('1.6 子框架 + 无关键词 SecurityError → sandbox（inFrame 兜底生效）',
    sub({ name: 'SecurityError', message: GESTURE_MSG }).kind === 'sandbox');
  // 【2026-10-31·契约变更】abort 的 msg 由 '' 改为非空（'已取消'）。断言只钉「非空」这个不变式，
  // 不钉具体字面量 —— 文案还会改，但「绝不能用空串把用户刚看到的提示洗掉」这条不能退。
  ok('1.7 AbortError 优先于一切 → abort 且 msg 非空（漏判也不会用空串洗掉提示）',
    (function () {
      const r = top({ name: 'AbortError', message: 'x' });
      return r.kind === 'abort' && typeof r.msg === 'string' && r.msg.length > 0;
    })());
  ok('1.8 AbortError 在子框架里也仍是 abort（不许被沙箱分支吞掉）',
    sub({ name: 'AbortError', message: 'x' }).kind === 'abort');
  ok('1.9 非 SecurityError → other', top({ name: 'NotAllowedError', message: 'denied' }).kind === 'other');
  ok('1.10 裸字符串 / null / undefined 不抛错', (function () {
    try { return top('boom').kind === 'other' && top(null).kind === 'other' && top(undefined).kind === 'other' } catch (e) { return false }
  })());
})();

console.log('\n===== 2. jsonPanelBodyHTML：esc() 真的挡住了标签（真拼 HTML，不看源码正则）=====');
(function () {
  const STYLE = 'STYLE';
  function build(mode, data, draft) {
    return new Function('data', 'esc', 'JSONIO_TA_STYLE', 'exportDocText', 'return (' + BODY_HTML + ')')(
      data, esc, STYLE, function () { return JSON.stringify(data, null, 2) })(mode, draft);
  }
  const hostile = { settings: { name: '</textarea><img src=x onerror="window.__qaXss=2"><script>window.__qaXss=1<\/script>&amp;' } };
  const html = build('out', hostile, null);
  ok('2.1 out 模式：数据里的 </textarea> 已被转义（原文中不含裸 </textarea> 之外的闭合）',
    html.indexOf('</textarea><img') < 0, html.slice(-120));
  ok('2.2 out 模式：数据里的 <img onerror> 已转义成 &lt;img',
    html.indexOf('<img') < 0 && html.indexOf('&lt;img') >= 0);
  ok('2.3 out 模式：数据里的 <script> 已转义（不会新增脚本块）',
    html.indexOf('<script>') < 0 && html.indexOf('&lt;script&gt;') >= 0);
  ok('2.4 out 模式：& 被转成 &amp; 而不是原样',
    html.indexOf('&amp;amp;') >= 0);
  ok('2.5 out 模式只读 + id 唯一', /id="jsonIOText" data-jsonio="out" readonly/.test(html));
  // 模拟 textarea 的 RCDATA 解码，确认「转义一次」恰好还原成原 JSON
  function rcdata(h) {
    const m = h.match(/<textarea[^>]*>([\s\S]*)<\/textarea>/);
    if (!m) return null;
    return m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  const got = rcdata(html);
  ok('2.6 经 RCDATA 解码后与 JSON.stringify(data,null,2) 逐字符相等（esc 只用了一次，没双份）',
    got === JSON.stringify(hostile, null, 2), { gotLen: got && got.length, wantLen: JSON.stringify(hostile, null, 2).length });

  const inHtml = build('in', hostile, 'a"b</textarea>&amp;');
  ok('2.7 in 模式：草稿同样过 esc()', inHtml.indexOf('</textarea>&amp;') < 0 && /&lt;\/textarea&gt;/.test(inHtml));
  ok('2.8 in 模式：draft=null 时文本框为空', /<textarea[^>]*><\/textarea>/.test(build('in', hostile, null)));
  ok('2.9 两种模式都只有一个 textarea', (html.match(/<textarea/g) || []).length === 1 && (inHtml.match(/<textarea/g) || []).length === 1);
})();

console.log('\n===== 2b. jsonCopyText：去掉注释后，同步的 Ctrl+C 落地点必须真的还在 =====');
(function () {
  // 为什么单独测这一条：data.js 的 T16.15 用 /Ctrl\+C/.test(函数体) 判定，**注释也算数**。
  // 2026-10-31 工程师在 jsonCopyText 里加了一行注释「手机上没有 Ctrl+C …」，从此把兜底
  // toast 整句删掉，T16.15 照样通过（静态变异 S8 实测存活）。所以这里先把注释剥掉再断言。
  const COPY = body('jsonCopyText');
  const noComment = COPY
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');   // 不误吃 http:// 之类（本函数没有，但保持通用）

  ok('2b.1 剥掉注释后仍有「已全选，请按 Ctrl+C 复制」这类**代码**里的兜底文案',
    /toast\(['"][^'"]*Ctrl\+C[^'"]*['"]\)/.test(noComment),
    { hasInCode: /Ctrl\+C/.test(noComment) });
  ok('2b.2 剥掉注释后仍有 execCommand(copy) 这一级', /execCommand\('copy'\)/.test(noComment));
  ok('2b.3 剥掉注释后仍有 navigator.clipboard 这一级', /navigator\.clipboard/.test(noComment));
  ok('2b.4 顺序是「同步优先」：select() 早于 clipboard.writeText（否则永不 settle 时点了没反应）',
    noComment.indexOf('ta.select()') >= 0
    && noComment.indexOf('ta.select()') < noComment.indexOf('writeText'));
  ok('2b.5 原文里确实存在注释（说明 2b 的剥离动作不是空转）',
    COPY.length > noComment.length, { withComments: COPY.length, stripped: noComment.length });
})();

console.log('\n===== 3. fsErrRoute：三个分支真跑（abort 静默 / sandbox 开面板 / other 中文提示）=====');
(function () {
  function route(inFrame, mode, err) {
    const calls = { toast: [], panel: [] };
    const f = new Function('fsErrInfo', 'inSandbox', 'toast', 'openJsonPanel', 'return (' + FS_ROUTE + ')')(
      fsErrInfo(inFrame), function () { return inFrame; },
      function (m) { calls.toast.push(m) }, function (m) { calls.panel.push(m) });
    f(mode, err);
    return calls;
  }
  const a = route(true, 'in', { name: 'AbortError', message: 'The user aborted a request.' });
  ok('3.1 abort：不弹提示', a.toast.length === 0, a.toast);
  ok('3.2 abort：不开面板', a.panel.length === 0, a.panel);

  ['in', 'out'].forEach(function (mode) {
    const r = route(true, mode, { name: 'SecurityError', message: CROSS_MSG });
    ok('3.3 sandbox(' + mode + ')：开对应模式的面板', r.panel.length === 1 && r.panel[0] === mode, r.panel);
    ok('3.4 sandbox(' + mode + ')：提示是中文且点明内嵌预览/文件选择器',
      r.toast.length === 1 && /内嵌预览/.test(r.toast[0]) && /文件选择器/.test(r.toast[0]), r.toast);
    ok('3.5 sandbox(' + mode + ')：提示里没有英文原文',
      r.toast.length === 1 && !/showSaveFilePicker|aren't allowed|Sandboxed documents|Cross origin/i.test(r.toast[0]), r.toast);
  });

  const o = route(false, 'in', { name: 'SecurityError', message: GESTURE_MSG });
  ok('3.6 顶层窗口的 other 错误：不开面板（不把用户塞进文本面板）', o.panel.length === 0, o.panel);
  ok('3.7 顶层窗口的 other 错误：照样给中文提示并保留原始 message',
    o.toast.length === 1 && /^无法打开文件选择器：/.test(o.toast[0]) && /user gesture/.test(o.toast[0]), o.toast);
})();

console.log('\n===== 4. jsonLoadText：解析失败/形状不像本应用数据时绝不动数据、不关面板 =====');
(function () {
  const before = { settings: { name: '原数据' }, dev: { tasks: [{ id: 'a' }] } };
  const calls = { toast: [], closed: 0, saved: 0, refreshed: 0, staged: [] };
  const taValue = { v: '这不是 JSON' };

  // 从源码里把形状守卫一起抽出来，用一份和 STRUCT 同形的假表驱动（不写死键名）
  const LOOKS = body('looksLikeDataDoc');
  const UNWRAP = body('unwrapExportDoc');
  const unwrap = new Function('EXPORT_FORMAT','EXPORT_VERSION','return (' + UNWRAP + ')')('laidian', 1);
  const FAKE_STRUCT = {
    lists: [],
    groups: { media: ['a'], dev: ['b'], level: ['c'], habit: ['d'], routine: ['e'], achieve: ['f'], ending: ['g'], quality: ['h'], content: ['i'], report: ['j'] }
  };
  const looksLike = new Function('STRUCT', 'unwrapExportDoc', 'return (' + LOOKS + ')')(FAKE_STRUCT, unwrap);

  // ⚠️ 必须让 `data` 与 jsonLoadText 处在**同一个作用域**里：源码是 `data=normalize(obj)`，
  //   若把 data 当参数传进去，赋值只会改到参数（局部变量），外面永远看不到 —— 上一版就栽在这里。
  function harness(normFn) {
    const body = 'var data=__d;\n' + LOAD_TEXT + '\njsonLoadText();\nreturn data;';
    const f = new Function('$', '__d', 'normalize', 'scheduleSave', 'refreshAll', 'closeModal', 'toast',
      'looksLikeDataDoc', 'stageImport', body)(
      function () { return { value: taValue.v } }, before, normFn,
      function () { calls.saved++ }, function () { calls.refreshed++ },
      function () { calls.closed++ }, function (m) { calls.toast.push(m) }, looksLike,
      // 【P0-B】导入两段式：合法文本只交给 stageImport（预览），落地发生在用户点「确认导入」
      function (obj, src, draft) { calls.staged.push([obj, src, draft]) });
    return f;
  }

  let data = harness(function (o) { return o });
  ok('4.1 非法文本：提示「文本不是有效的数据 JSON」', calls.toast.length === 1 && calls.toast[0] === '文本不是有效的数据 JSON', calls.toast);
  ok('4.2 非法文本：数据未被清空/未改写', JSON.stringify(data) === JSON.stringify(before), data);
  ok('4.3 非法文本：面板不关', calls.closed === 0);
  ok('4.4 非法文本：不落盘、不重渲染', calls.saved === 0 && calls.refreshed === 0);

  taValue.v = '   \n\t ';
  calls.toast.length = 0;
  data = harness(function (o) { return o });
  ok('4.5 空白文本：只提示，不动数据', calls.toast.length === 1 && calls.toast[0] === '请先粘贴 JSON 文本'
    && JSON.stringify(data) === JSON.stringify(before), calls.toast);

  // ---- 形状守卫本身（looksLikeDataDoc）----
  const rejects = ['{}', '[]', 'null', '"abc"', '123', 'true', '{"a":1}', '{"settings":{"name":"x"}}', '[1,2,3]'];
  const leaked = rejects.filter(function (p) { return looksLike(JSON.parse(p)) === true });
  ok('4.5b 形状守卫：9 种「能解析但不是本应用数据」的输入全部判 false', leaked.length === 0, leaked);
  ok('4.5c 形状守卫：真实导出（含任一顶层组名）判 true', looksLike({ media: {}, dev: {}, report: {} }) === true);
  ok('4.5d 形状守卫：空数据导出（顶层组名在、组内为空）也判 true', looksLike({ media: {}, settings: {} }) === true);

  // ---- 这些文本必须被 jsonLoadText 拒掉、且数据/面板原样 ----
  const rejected = [];
  rejects.forEach(function (p) {
    taValue.v = p;
    calls.toast.length = 0;
    const d2 = harness(function (o) { return o });
    const okToast = calls.toast.length === 1 && calls.toast[0] === '这段文本不像本应用的数据，已停止导入（现有数据未改动）';
    if (!(okToast && JSON.stringify(d2) === JSON.stringify(before) && calls.closed === 0)) {
      rejected.push({ payload: p, toast: calls.toast, data: d2 });
    }
  });
  ok('4.5e 9 种形状不合法的文本：一律拒绝、数据不变、面板不关', rejected.length === 0, rejected);

  // 【反向·别一刀切过头】真实空数据导出 / 「只有组键、字段不全」的老数据必须**接受**
  taValue.v = JSON.stringify({ media: {}, dev: {}, report: {} });
  calls.toast.length = 0; calls.closed = 0; calls.staged.length = 0;
  harness(function (o) { return o });
  ok('4.5f 空数据导出（组内全空）必须被接受并交给导入预览',
    calls.staged.length === 1 && calls.toast.length === 0 && calls.closed === 0,
    { staged: calls.staged.length, toast: calls.toast, closed: calls.closed });
  taValue.v = JSON.stringify({ dev: { tasks: [] } });
  calls.toast.length = 0; calls.closed = 0; calls.staged.length = 0;
  harness(function (o) { return o });
  ok('4.5g 「只有组键、字段不全」的老数据也必须被接受',
    calls.staged.length === 1 && calls.toast.length === 0 && calls.closed === 0,
    { staged: calls.staged.length, toast: calls.toast, closed: calls.closed });

  taValue.v = JSON.stringify({ settings: { name: '新数据' }, dev: { tasks: [{ id: 'z' }] } });
  calls.toast.length = 0; calls.staged.length = 0;
  // 上面 4.5f / 4.5g 会改动计数，4.6 数的是「本次调用发生了几次」，所以必须先归零。
  calls.saved = 0; calls.refreshed = 0; calls.closed = 0;
  let seenByNormalize = null;
  data = harness(function (o) { seenByNormalize = o; return { settings: { name: '规整后' } } });
  ok('4.6 合法文本：只交给 stageImport（预览），不直接改数据、不落盘、不关面板',
    calls.staged.length === 1 && calls.saved === 0 && calls.refreshed === 0 && calls.closed === 0
    && calls.toast.length === 0 && !seenByNormalize,
    { staged: calls.staged.length, saved: calls.saved, refreshed: calls.refreshed, closed: calls.closed, toast: calls.toast });
  ok('4.7 合法文本：交给 stageImport 的是解析后的原对象 + 来源标记',
    !!(calls.staged[0] && calls.staged[0][0] && calls.staged[0][0].settings
      && calls.staged[0][0].settings.name === '新数据' && calls.staged[0][1] === '粘贴文本'),
    calls.staged[0] ? { src: calls.staged[0][1] } : null);
  ok('4.8 合法文本：jsonLoadText 不改写 data（改写只在「确认导入」时发生）',
    JSON.stringify(data) === JSON.stringify(before), data);
})();

console.log('\n===== 4a. 同一句沙箱提示必须只有一种说法（三处 toast 逐字相同，死文案单独记录）=====');
(function () {
  // team-lead 点名：connect / openfile 在 !HAS_FS 沙箱里补的 toast 必须与 fsErrRoute 那句
  // **逐字相同**，别造第二套说法；backup 不要补这句（它本来就不 toast）。
  function firstToast(fn) {
    const m = body(fn).match(/toast\('([^']*)'\)/);
    return m ? m[1] : null;
  }
  const tRoute = firstToast('fsErrRoute');
  // 【v87】三入口合并：只剩 pickDataFile 需要验「提示逐字相同」；两个旧入口与 backupAs 已删。
  const tConnect = firstToast('pickDataFile');
  ok('4a.1 fsErrRoute 的沙箱提示可抽取', !!tRoute, tRoute);
  ok('4a.2 pickDataFile 的提示与 fsErrRoute 逐字相同', tConnect === tRoute, { pickfile: tConnect, route: tRoute });
  ok('4a.3 [v87] 旧的两个入口已删（connectNewFile / openExistingFile 不再存在，不留第二条路径）',
    !/function connectNewFile\(/.test(s) && !/function openExistingFile\(/.test(s));
  ok('4a.4 这句提示必须包含「已为你打开『数据中转』面板」这半句（否则用户不知面板哪来的）',
    !!tRoute && tRoute.indexOf('已为你打开「数据中转」面板') >= 0, tRoute);
  ok('4a.5 [v87] 备份已并入导出：backupAs 不再存在（同一个动作不允许两套可靠性）',
    !/function backupAs\(/.test(s));

  // 【已知瑕疵·不作为缺陷】fsErrInfo 里 sandbox 分支的 msg 是**死文案**：fsErrRoute 的 sandbox
  //   分支用的是自己硬编码的整句（多了「；已为你打开『数据中转』面板」）。两处 msg 不参与渲染，
  //   所以现在不会导致显示不一致；但将来谁把 fsErrRoute 改成 toast(info.msg)，就会丢掉那半句。
  const msgs = (FS_ERR.match(/msg:'(当前页面在内嵌预览里[^']*)'/g) || [])
    .map(function (x) { return x.replace(/^msg:'/, '').replace(/'$/, '') });
  ok('4a.6 [记录] fsErrInfo 里 sandbox 分支的 msg 确有 2 处、且都不含「已为你打开」半句（比对 = 死文案）',
    msgs.length === 2 && msgs.every(function (m) { return m.indexOf('已为你打开') < 0 }), msgs);
  ok('4a.7 fsErrRoute 的 sandbox 分支没有改用 info.msg（否则会丢半句）',
    !/if\(info\.kind==='sandbox'\)\{\s*toast\(info\.msg/.test(FS_ROUTE));
})();

console.log('\n===== 4b. 导出只剩一条实现（备份已并入导出，唯一文件入口是 pickDataFile）=====');
(function () {
  // 【v87】backupAs 已删除。理由：它与 exportJSON 写入内容**逐字节相同**（都是
  //   JSON.stringify(data,null,2)），只差文件名前缀，却有两套失败处理（备份有降级、导出无条件
  //   报「已导出」）。同一动作两种可靠性本身就是缺陷，合并成一条并补上降级。
  ok('4b.1 [v87] backupAs 已删除（不留第二条导出路径）', !/function backupAs\(/.test(s));

  const EXPORT = body('exportJSON');
  ok('4b.2 导出的分发行仍在（data-act="export" → exportJSON，沙箱改道面板）',
    /if\(a==='export'\)return inSandbox\(\)\?openJsonPanel\('out'\):exportJSON\(\);/.test(s));
  ok('4b.3 浏览器路径包在 try 里，失败必开 out 面板（不再谎报成功）',
    /try\{[\s\S]{0,600}a\.download=/.test(EXPORT) && /catch\(e\)\{[\s\S]{0,200}openJsonPanel\('out'\)/.test(EXPORT));
  ok('4b.4 宿主分支仍在（M2 的系统保存能力不许回退）',
    /store\.mode==='host'&&HOST\.bridge&&HOST\.bridge\.saveText/.test(EXPORT));
  ok('4b.5 [反向] catch 里不许出现「已导出 JSON 文件」（那是成功才该说的话）',
    !/catch\(e\)\{[\s\S]{0,240}已导出 JSON 文件/.test(EXPORT));

  // 唯一的文件入口：把函数编译出来，只喂它在 !HAS_FS 早期返回分支会用到的依赖。
  // （HAS_FS 为真时后面那段 showSaveFilePicker 不会被求值，未定义的依赖不会报错。）
  function callEntry(fnName, hasFS, sandboxed) {
    const calls = { panel: [], toast: [] };
    const f = new Function('HAS_FS', 'inSandbox', 'openJsonPanel', 'toast', 'store', 'HOST', 'nativeFileImport',
      'return (' + body(fnName) + ')')(
      hasFS, function () { return sandboxed },
      function (m) { calls.panel.push(m) }, function (m) { calls.toast.push(m) },
      {}, {}, function () { return false });
    f();
    return calls;
  }

  const sbx = callEntry('pickDataFile', false, true);
  ok('4b.6 pickDataFile：沙箱 + 无 FS API → 开「从文本载入」面板（in）',
    sbx.panel.length === 1 && sbx.panel[0] === 'in', sbx.panel);
  ok('4b.7 pickDataFile：沙箱 + 无 FS API → 说清原因再给面板，不用「请用 Edge 或 Chrome」堵人',
    sbx.toast.every(function (x) { return !/请用 Edge 或 Chrome/.test(x) })
    && sbx.toast.some(function (x) { return /内嵌预览/.test(x) && /文件选择器/.test(x) }), sbx.toast);

  const top = callEntry('pickDataFile', false, false);
  ok('4b.8 pickDataFile：顶层窗口 + 无 FS API → 保留原文案、不开面板（旧行为不许被带歪）',
    top.panel.length === 0 && top.toast.length === 1 && /请用 Edge 或 Chrome/.test(top.toast[0]), top);
})();

console.log('\n===== 5. inSandbox：只比较引用，且判不出时按「是」处理 =====');
(function () {
  function call(self, top) {
    const w = { self: self, top: top };
    return new Function('window', 'return (' + IN_SANDBOX + ')')(w)();
  }
  const same = {};                       // ⚠️ 顶层窗口里 self 与 top 是**同一个引用**
  ok('5.1 self===top → false（顶层窗口）', call(same, same) === false, call(same, same));
  ok('5.2 self!==top → true（子框架）', call({}, {}) === true, call({}, {}));
  ok('5.3 比较引用不读顶层属性：self/top 是互不相同的空对象也不会抛错',
    (function () { try { call({ x: 1 }, { y: 2 }); return true } catch (e) { return false } })());
  ok('5.4 读取时抛错 → 返回 true（宁可多一步，也不让选择器炸）', (function () {
    const w = {};
    Object.defineProperty(w, 'top', { get: function () { throw new Error('SecurityError') } });
    Object.defineProperty(w, 'self', { get: function () { return {} } });
    try { return new Function('window', 'return (' + IN_SANDBOX + ')')(w)() === true } catch (e) { return false }
  })());
  ok('5.5 函数体不出现 top.document / top.location（跨域会抛）',
    !/top\.document|top\.location/.test(IN_SANDBOX) && !/window\.top\./.test(IN_SANDBOX));
})();

console.log('\n===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
process.exit(fail ? 1 : 0);
