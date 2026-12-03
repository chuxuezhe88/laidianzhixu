// _qa/sandbox_top_probe.js —— 【2026-10-31】顶层窗口（非沙箱）回归探针
// 目的：证明「沙箱兜底」没有把顶层窗口的正常路径带歪 —— 在独立窗口里
//   「导出 JSON」仍走 <a download>、「导入 JSON」仍走 <input type=file>、
//   数据卡不出现「内嵌预览」提示、错误分类不会把正常错误误判成沙箱。
//
// ⚠️【2026-10-31 · QA 修订】两处必须离手：
//   ① 「导出 JSON」会真的 <a download>.click() —— 实测无头 Edge 会挂住这个下载永不退出
//      （--dump-dom 已写出 DOM，进程却被下载吊着），只能靠看门狗 kill。本探针把
//      HTMLAnchorElement.prototype.click 里带 download 的那一次桩成**记录器**：
//      分支照原样跑，只是不真下载。断言因此比原来更强 —— 能证明「确实走了 a[download] 路径」，
//      而不只是「没开面板」。
//   ② 「导入 JSON」会 $ ('#fileInput').click()。实测这一下**不会**挂（headless 不弹原生框），
//      但为免某些环境下真弹框，也在实例上桩成计数器：同样从「没开面板」升级为
//      「确实把点击交给了 #fileInput」。
//   「连接数据文件 / 打开已有文件 / 另存为备份」仍然**绝不点** —— 它们走 showSaveFilePicker，
//   顶层窗口里会等一个永不出现的原生对话框，把无头 Edge 挂死。
'use strict';
(function () {
  var R = { steps: [], bad: [], err: null, sandboxed: null, dl: [], fi: 0 };
  function chk(name, cond, extra) {
    R.steps.push({ name: name, ok: !!cond, extra: extra === undefined ? null : extra });
    if (!cond) R.bad.push(name + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra)));
  }
  var q = function (sel) { return document.querySelector(sel) };
  var toastText = function () { var t = q('#toast'); return t ? t.textContent : '' };
  function click(act) { var el = q('[data-act="' + act + '"]'); if (el) el.click(); return el }

  // ---- 把「真下载」「真原生框」换成记录器（见文件头 ①②）----
  // QA_NO_STUB=1 只是**自证用**的开关：让本探针退回「真下载」的老行为，
  // 用来确认 runner 的看门狗确实会报「未能自行退出」，而不是安静地给一张全绿报表。
  var NO_STUB = /[?&]qaNoStub=1/.test(location.search);
  R.noStub = NO_STUB;
  (function installStubs() {
    if (NO_STUB) return;
    var proto = window.HTMLAnchorElement && HTMLAnchorElement.prototype;
    if (proto && proto.click) {
      var orig = proto.click;
      proto.click = function () {
        if (this.hasAttribute && this.hasAttribute('download')) {
          R.dl.push({
            download: String(this.getAttribute('download') || ''),
            href: String(this.getAttribute('href') || '').slice(0, 12)
          });
          return;                                  // 不真下载
        }
        return orig.apply(this, arguments);
      };
    }
    var fi = q('#fileInput');
    if (fi) fi.click = function () { R.fi++; };     // 不弹原生框
  })();

  var plan = [
    { n: '① 顶层窗口判定', fn: function (next) {
      var A = window.__api;
      R.sandboxed = (window.self !== window.top);
      chk('① 本页是顶层窗口（self===top）', R.sandboxed === false, R.sandboxed);
      chk('① inSandbox() 返回 false（判不出时返回 true 的兜底没有误伤顶层窗口）',
        A.inSandbox() === false, A.inSandbox());
      next();
    } },

    { n: '② 数据卡不出现「内嵌预览」提示', fn: function (next) {
      // 【v71】设置页改成「左导航 + 右内容」：数据文件卡在「数据与备份」这一格
      window.__api.setPage('settings');window.__api.ui.setTab='data';window.__api.refreshAll();
      // 只扫 .hint 元素文本：本探针是内联 <script>，扫 body.innerHTML 会把源码字面量算进去。
      var hints = Array.prototype.slice.call(document.querySelectorAll('.hint'))
        .map(function (e) { return e.textContent });
      var sbx = hints.filter(function (t) { return t.indexOf('当前处于内嵌预览') >= 0 });
      chk('② 没有沙箱提示文案', sbx.length === 0, sbx);
      chk('② 页面任何位置都不出现「内嵌预览」字样',
        document.body.innerText.indexOf('内嵌预览') < 0);
      chk('② 三个文件入口都在（选择数据文件 / 导出 / 导入）', ['pickfile', 'export', 'import']
        .every(function (a) { return !!q('[data-act="' + a + '"]') }));
      chk('② [v87] 旧的三条入口已合并（connect / openfile / backup 不再渲染）',
        ['connect', 'openfile', 'backup'].every(function (a) { return !q('[data-act="' + a + '"]') }));
      next();
    } },

    { n: '③ 顶层窗口「导出 JSON」仍走 a[download]，不开文本面板', fn: function (next) {
      var A = window.__api;
      R.dl.length = 0;
      click('export');
      chk('③ 确实走了一条 <a download>（不是被改道到面板）', R.dl.length === 1, R.dl);
      chk('③ 下载文件名仍是「来点秩序-<日期>.json」',
        R.dl.length === 1 && /^来点秩序-\d{4}-\d{2}-\d{2}\.json$/.test(R.dl[0].download), R.dl[0] && R.dl[0].download);
      chk('③ 没有开文本面板（ui.modal 仍为空）', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('③ 页面上没有 jsonIOText 文本框', !q('#jsonIOText'));
      chk('③ 提示仍是「已导出 JSON 文件」', toastText() === '已导出 JSON 文件', toastText());
      next();
    } },

    { n: '④ 顶层窗口「导入 JSON」仍走 input[type=file]，不开文本面板', fn: function (next) {
      var A = window.__api;
      R.fi = 0;
      var t0 = toastText();
      click('import');
      chk('④ 点击确实交给了 #fileInput（不是被改道到面板）', R.fi === 1, R.fi);
      chk('④ 没有开文本面板', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('④ 页面上没有 jsonIOText 文本框', !q('#jsonIOText'));
      chk('④ 文件输入框仍在（change → importJSON）', !!q('#fileInput'));
      chk('④ 没弹任何提示（选文件本身不该有提示）', toastText() === t0, { before: t0, after: toastText() });
      next();
    } },

    { n: '⑤ 顶层窗口也能用文本面板（用户主动要时不该被拦住）', fn: function (next) {
      var A = window.__api;
      A.openJsonPanel('out');
      chk('⑤ 主动 openJsonPanel("out") 正常打开',
        !!A.ui.modal && A.ui.modal.type === 'jsonio' && A.ui.modal.mode === 'out');
      var t = q('#jsonIOText');
      chk('⑤ 文本内容 = 当前数据的导出包装', (function(){
        try{var p=JSON.parse(t.value);return p.format==='laidian'&&p.exportVersion===1&&JSON.stringify(p.data)===JSON.stringify(A.getData())}catch(e){return false}
      })());
      A.closeModal();
      A.openJsonPanel('in');
      chk('⑤ 主动 openJsonPanel("in") 也能开，且初始为空',
        !!A.ui.modal && A.ui.modal.mode === 'in' && !!q('#jsonIOText') && q('#jsonIOText').value === '');
      A.closeModal();
      next();
    } },

    // 【关键】/cross.?origin/i 这条放宽不能把「正常环境里的 SecurityError」误判成沙箱：
    //   误判后果 = 用户在顶层窗口被塞进文本面板，多绕一步。
    //   注意 fsErrInfo 在顶层窗口里的第二道判据是 `inSandbox()`，本步正是在真·顶层窗口里跑。
    { n: '⑥ 错误分类矩阵：放宽的 cross-origin 匹配没有把顶层窗口的正常错误误判成沙箱', fn: function (next) {
      var A = window.__api;
      var sbx1 = A.fsErrInfo({ name: 'SecurityError', message: "Failed to execute 'showSaveFilePicker' on 'Window': Sandboxed documents aren't allowed to show a file picker." });
      chk('⑥-a 真沙箱文案（含 Sandboxed）→ sandbox', sbx1.kind === 'sandbox', sbx1);
      var sbx2 = A.fsErrInfo({ name: 'SecurityError', message: "Failed to execute 'showSaveFilePicker' on 'Window': Cross origin sub frames aren't allowed to show a file picker." });
      chk('⑥-b 实测变体（含 Cross origin）→ sandbox', sbx2.kind === 'sandbox', sbx2);
      // File System Access API 在**非沙箱**顶层窗口里最典型的真错：没有用户手势。
      var g1 = A.fsErrInfo({ name: 'SecurityError', message: 'Must be handling a user gesture to show a file picker.' });
      chk('⑥-c [防误判] 顶层窗口里「无用户手势」的 SecurityError → other（不许当沙箱）',
        g1.kind === 'other', g1);
      chk('⑥-c2 其文案保留原始 message（便于排查）', /user gesture/.test(g1.msg), g1.msg);
      var g2 = A.fsErrInfo({ name: 'SecurityError', message: 'Blocked by policy' });
      chk('⑥-d [防误判] 顶层窗口里无关键词的 SecurityError → other', g2.kind === 'other', g2);
      var ab = A.fsErrInfo({ name: 'AbortError', message: 'The user aborted a request.' });
      // 【2026-10-31·契约变更】msg 由 '' 改为非空（'已取消'）：只钉「非空」不变式，不钉字面量
      chk('⑥-e AbortError → abort 且 msg 非空', ab.kind === 'abort' && typeof ab.msg === 'string' && ab.msg.length > 0, ab);
      var na = A.fsErrInfo({ name: 'NotAllowedError', message: 'denied' });
      chk('⑥-f NotAllowedError → other', na.kind === 'other', na);
      chk('⑥-g 裸字符串 / null 不抛错', (function () { try { return A.fsErrInfo('boom').kind === 'other' && A.fsErrInfo(null).kind === 'other' } catch (e) { return false } })());
      next();
    } },

    { n: '⑦ 顶层窗口里「非沙箱」错误不改道面板，取消完全静默', fn: function (next) {
      var A = window.__api;
      var before = toastText();
      A.fsErrRoute('out', { name: 'AbortError', message: 'aborted' });
      chk('⑦ 取消（AbortError）不开面板', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('⑦ 取消（AbortError）不改提示', toastText() === before, { before: before, after: toastText() });

      var before2 = toastText();
      A.fsErrRoute('in', { name: 'SecurityError', message: 'Must be handling a user gesture to show a file picker.' });
      chk('⑦ [防误判] 顶层窗口的 other 错误**不**开面板（不把用户塞进文本面板）',
        A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('⑦ [防误判] 但必须给出中文提示（真错误不能被吞掉）',
        /^无法打开文件选择器：/.test(toastText()) && toastText() !== before2, toastText());
      next();
    } },

    { n: '⑧ 收尾：全程无未捕获异常', fn: function (next) {
      chk('⑧ 无未捕获异常', (window.__qaUnhandled || []).length === 0, window.__qaUnhandled);
      next();
    } }
  ];

  // 未捕获异常收集（放在最前，覆盖全部步骤）
  window.__qaUnhandled = [];
  window.addEventListener('unhandledrejection', function (e) {
    window.__qaUnhandled.push('unhandledrejection:' + String((e.reason && (e.reason.name + ':' + e.reason.message)) || e.reason));
  });
  window.addEventListener('error', function (e) { window.__qaUnhandled.push('error:' + String(e.message || '')) });

  var i = 0;
  function runNext() {
    if (i >= plan.length) { report(); return }
    var st = plan[i++];
    var moved = false;
    var next = function (cont) {
      if (moved) return;
      moved = true;
      if (cont === false) { report(); return }
      setTimeout(runNext, 40);
    };
    try { st.fn(next) } catch (e) { chk(st.n + '（步骤自身抛错）', false, e.message); report() }
  }
  function report() {
    R.sandboxed = (window.self !== window.top);
    var pre = document.createElement('pre');
    pre.id = '__qa_out';
    pre.textContent = JSON.stringify(R);
    document.body.appendChild(pre);
  }
  var t0 = 0;
  (function boot() {
    if (window.__qaReady && window.__api) { setTimeout(runNext, 150); return }
    if (t0++ > 400) { chk('页面已 boot（__qaReady）', false, 'timeout'); report(); return }
    setTimeout(boot, 20);
  })();
})();
