// _qa/sandbox_probe.js —— 【2026-10-31·内嵌预览】沙箱 iframe **内部**探针
// 目的：验收「iframe sandbox 里文件选择器被禁」时，三个文件按钮不再炸、数据仍能进出。
// 运行环境：本脚本被注入到应用的临时副本里，由 _qa/sandbox.js 放进
//   <iframe sandbox="allow-scripts allow-same-origin"> 中加载（这正是 WorkBuddy 预览面板的形态）。
// 依赖：window.__api（由 runner 注入 __qaExpose() 暴露的内部函数与数据 getter）。
//
// 【2026-10-31 · QA 加固】在工程师原有的 35 条之上补了四类原来没有覆盖的东西：
//   A. 敌意数据的导出→导入 round-trip（</textarea> / <script> / &amp; / 引号 / 换行 / emoji /
//      U+2028 —— 检验 esc() 在 textarea(RCDATA) 里既不漏也不双份）；
//   B. 复制三级兜底的**确定性**验证：把 execCommand 桩成失败、clipboard 桩成「永不 settle」，
//      此时必须**同步**给出「已全选，请按 Ctrl+C 复制」。（原来只断言「两种文案之一」，
//      在 execCommand 恰好成功的环境下，连「只写异步 clipboard」这种坏实现也能蒙过。）
//   C. 「下载文件」按钮（jsondl）—— 原来完全没测。
//   D. in 面板粘贴空白 / 分类矩阵在子框架内的口径。
'use strict';
(function () {
  var R = { steps: [], bad: [], err: null, sandboxed: null, dl: [], fi: 0, real: [] };

  // 【现实锚点】把两个选择器包一层：记录**真实浏览器**给出的拒绝原因，再把异常原样抛回去。
  //   意义：只有真实 message 才谈得上「分类对不对」。用自己编的字符串去断言分类，
  //   等于让被测对象考自己出的卷子 —— 真实文案究竟是 "Sandboxed documents…" 还是
  //   "Cross origin sub frames…"，决定了 /cross.?origin/i 那条放宽到底有没有用。
  (function wrapPickers() {
    ['showSaveFilePicker', 'showOpenFilePicker'].forEach(function (name) {
      var orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function () {
        var p = orig.apply(window, arguments);
        if (!p || !p.catch) return p;
        return p.catch(function (e) {
          R.real.push({ api: name, name: String((e && e.name) || ''), message: String((e && e.message) || '') });
          throw e;
        });
      };
    });
  })();
  function chk(name, cond, extra) {
    R.steps.push({ name: name, ok: !!cond, extra: extra === undefined ? null : extra });
    if (!cond) R.bad.push(name + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra)));
  }
  var q = function (sel) { return document.querySelector(sel) };
  var ta = function () { return q('#jsonIOText') };
  var toastText = function () { var t = q('#toast'); return t ? t.textContent : '' };
  var unhandled = [];
  window.addEventListener('unhandledrejection', function (e) {
    unhandled.push('unhandledrejection:' + String((e.reason && (e.reason.name + ':' + e.reason.message)) || e.reason));
  });
  window.addEventListener('error', function (e) { unhandled.push('error:' + String(e.message || '')) });

  // 【安全桩】沙箱里 <a download>.click() 未必真的下载，但无头 Edge 同样可能被它吊住不退出
  //   （实测顶层窗口如此，见 _qa/sandbox_top_probe.js 文件头）。本探针要测「有没有走下载」，
  //   不要真的去下载 → 桩成记录器。顶层窗口那边由 sandbox_top.js 负责验真下载路径。
  var dlHits = [];
  (function stubDownloads() {
    var proto = window.HTMLAnchorElement && HTMLAnchorElement.prototype;
    if (!proto || !proto.click) return;
    var orig = proto.click;
    proto.click = function () {
      if (this.hasAttribute && this.hasAttribute('download')) {
        dlHits.push({ download: String(this.getAttribute('download') || '') });
        return;
      }
      return orig.apply(this, arguments);
    };
  })();
  // 沙箱里**绝不能**退回去点 #fileInput（那正是被浏览器禁掉的东西）。
  //   桩成计数器：既避免任何环境下真弹原生框，又能把「有没有退回去」变成可断言的事实。
  (function stubFileInput() {
    var fi = q('#fileInput');
    if (fi) fi.click = function () { R.fi++; };
  })();

  // optional=true 表示「按钮可能本来就不在」（例如面板已被上一步关掉），不算失败。
  function click(act, optional) {
    var el = q('[data-act="' + act + '"]');
    if (!el) { if (!optional) chk('按钮存在 data-act=' + act, false); return null }
    el.click();
    return el;
  }
  // 【P0-B】导入改成两段式：点「载入」只进预览（modal.type='imp'），点「确认导入」才落地。
  //   老断言直接假定「点完 load 就关面板」，在新链路上会假红 —— 用这个助手把第二段补上。
  function importConfirm() {
    var m = window.__api && window.__api.ui && window.__api.ui.modal;
    if (!m || m.type !== 'imp') return false;
    var old=window.confirm;
    try{window.confirm=function(){return true};click('impok', true);}finally{window.confirm=old;}
    return true;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)) }
  // 记录总数：team-lead 要求「数据行数不变」，深比较之外再单独数一遍记录数（更贴近用户感受）
  function recCount(d) {
    var n = 0;
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (Object.prototype.toString.call(v) === '[object Array]') n += v.length;
        else if (v && typeof v === 'object') walk(v);
      });
    })(d);
    return n;
  }
  var SHAPE_TOAST = '这段文本不像本应用的数据，已停止导入（现有数据未改动）';
  // fsErrRoute 沙箱分支那句（connect/openfile 在 !HAS_FS 下必须逐字复用同一句，别造第二套说法）
  var SBX_TOAST = '当前页面在内嵌预览里，浏览器禁止弹出文件选择器；已为你打开「数据中转」面板';
  var ENGLISH_LEAK = /showSaveFilePicker|aren't allowed|isn't allowed|Sandboxed documents|Cross origin sub/i;

  // ---- 步骤表：每步签名 next(done)；done(true) 继续，done(false) 中止并记录 ----
  var plan = [
    { n: '页面已 boot（__qaReady）', fn: function (next) {
      var t = 0;
      (function poll() {
        if (window.__qaReady && window.__api) { next(); return }
        if (t++ > 300) { chk('页面已 boot（__qaReady）', false, 'timeout'); next(false); return }
        setTimeout(poll, 20);
      })();
    } },
    { n: '① 本页确实跑在沙箱子框架里（self!==top，inSandbox()===true）', fn: function (next) {
      var A = window.__api;
      R.sandboxed = (window.self !== window.top);
      chk('① 本页确实跑在沙箱子框架里（self!==top）', R.sandboxed === true, R.sandboxed);
      chk('① inSandbox() 与 self!==top 同口径', A.inSandbox() === true, A.inSandbox());
      next();
    } },
    { n: '② 设置页数据卡出现「内嵌预览」说明，且没藏按钮', fn: function (next) {
      var A = window.__api;
      // 【v71】设置页改成「左导航 + 右内容」：数据文件卡在「数据与备份」这一格
      A.setPage('settings');A.ui.setTab='data';A.refreshAll();
      // 只扫 .hint 元素的 textContent，不扫 body.innerHTML —— 本探针是内联 <script>，
      // 源码里的字面量会出现在 innerHTML 里，用 innerHTML 断言等于自己给自己放水（假绿）。
      var hints = Array.prototype.slice.call(document.querySelectorAll('.hint'))
        .map(function (e) { return e.textContent });
      var sbx = hints.filter(function (t) { return t.indexOf('当前处于内嵌预览') >= 0 });
      chk('② 数据卡渲染了沙箱说明（仅沙箱下出现 1 条）', sbx.length === 1, sbx.length);
      chk('② 说明里给了「该怎么办」（导出 JSON / 导入 JSON 会以文本面板打开）',
        sbx.length > 0 && /导出 JSON \/ 导入 JSON/.test(sbx[0]) && /文本面板/.test(sbx[0]),
        sbx[0] ? sbx[0].slice(0, 60) : null);
      chk('② 说明里给了「独立浏览器窗口」这条出路',
        sbx.length > 0 && sbx[0].indexOf('独立浏览器窗口') >= 0);
      chk('② 说明里讲清了「为什么不能用」（浏览器禁止沙箱文档弹文件选择器）',
        sbx.length > 0 && /禁止沙箱文档弹出文件选择器/.test(sbx[0]));
      chk('② 三个文件入口仍在（选择数据文件 / 导出 JSON / 导入 JSON，没有靠藏按钮「修」）',
        ['pickfile', 'export', 'import'].every(function (a) { return !!q('[data-act="' + a + '"]') }));
      chk('② [v87] 旧的三条入口已合并（connect / openfile / backup 不再渲染）',
        ['connect', 'openfile', 'backup'].every(function (a) { return !q('[data-act="' + a + '"]') }));
      next();
    } },
    { n: '③ 沙箱里点「导出 JSON」直接开文本面板（不走 a[download]）', fn: function (next) {
      var A = window.__api;
      dlHits.length = 0;
      click('export');
      var m = A.ui.modal;
      chk('③ 导出改道 openJsonPanel("out")', !!m && m.type === 'jsonio' && m.mode === 'out', m && m.type);
      chk('③ 面板标题为「导出数据（文本）」', !!m && m.title === '导出数据（文本）', m && m.title);
      chk('③ 没有触发任何 <a download>', dlHits.length === 0, dlHits);
      var t = ta();
      chk('③ textarea 存在且 id 唯一', !!t && document.querySelectorAll('#jsonIOText').length === 1);
      chk('③ textarea 只读', !!t && t.readOnly === true);
      var want = JSON.stringify(A.getData(), null, 2);
      var parsedOut = null;
      try { parsedOut = JSON.parse(t.value) } catch (e) { }
      chk('③ 文本是 laidian 导出包装（format/exportVersion/schemaVersion）',
        !!parsedOut && parsedOut.format === 'laidian' && parsedOut.exportVersion === 1
        && parsedOut.schemaVersion === (A.getData().version || 7),
        parsedOut ? { format: parsedOut.format, ev: parsedOut.exportVersion, sv: parsedOut.schemaVersion } : null);
      chk('③ 包装内 data 与当前数据深度相等', !!parsedOut && !!parsedOut.data
        && JSON.stringify(parsedOut.data) === JSON.stringify(A.getData()),
        parsedOut && parsedOut.data ? { got: JSON.stringify(parsedOut.data).length, want: JSON.stringify(A.getData()).length } : null);
      chk('③ 文本可被 JSON.parse 还原', !!parsedOut);
      chk('③ JSON.parse 后包装 data 与 data 深度相等', (function () {
        try { return JSON.stringify(parsedOut.data) === JSON.stringify(A.getData()) } catch (e) { return false }
      })());
      next();
    } },

    // ================= A. 敌意数据 round-trip（最容易写错的地方）=================
    { n: '③b 敌意数据 round-trip：</textarea>/<script>/&amp;/引号/换行/emoji/CRLF 逐字段相等', fn: function (next) {
      var A = window.__api;
      var d = A.getData();
      var origName = d.settings.name;
      var HOSTILE = [
        '</textarea>', '<TEXTAREA ></TEXTAREA>',
        // 【注入探针】img 的 onerror 在 innerHTML 插入时**会**执行（script 不会），
        //   所以它才是「esc() 被拿掉」这件事的真检测器；用 alert 会阻塞无头渲染器，绝不能用。
        '<img src=x onerror="window.__qaXss=2">',
        '<script>window.__qaXss=1<\/script>',
        '&amp;', '&lt;b&gt;', '&amp;lt;', '&#39;', '&#x27;', '&nbsp;',
        'a"b', "c'd", '`tick`', '\\back\\slash', '{"fake":"json"}',
        'line1\nline2', 'crlf\r\nend', '\tTAB',
        '\uD83D\uDE00\uD83C\uDF89\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC66', '\u2028\u2029'
      ].join('|');
      d.settings.name = HOSTILE;

      A.openJsonPanel('out');
      var t = ta();
      chk('③b 数据里的 </textarea> 没有额外劈出文本框（#jsonIOText 仍唯一）',
        document.querySelectorAll('#jsonIOText').length === 1,
        document.querySelectorAll('#jsonIOText').length);
      var root = q('#modalRoot');
      chk('③b 模态里没有被数据注入的元素（script/img 为 0，textarea 恰 1）',
        root.querySelectorAll('script').length === 0
        && root.querySelectorAll('img').length === 0
        && root.querySelectorAll('textarea').length === 1,
        { script: root.querySelectorAll('script').length, img: root.querySelectorAll('img').length, ta: root.querySelectorAll('textarea').length });
      // img onerror 在 innerHTML 插入时**会**执行 → 这一条才是「esc() 被拿掉」的硬检测器
      chk('③b 数据里的 <img onerror> 没有真的执行（无 HTML 注入）',
        window.__qaXss === undefined, window.__qaXss);

      var parsed = null;
      try { parsed = JSON.parse(t.value) } catch (e) { }
      var payload = parsed && parsed.format === 'laidian' ? parsed.data : parsed;
      chk('③b 导出文本仍可 JSON.parse', !!parsed);
      chk('③b 导出文本 JSON.parse 后与 data 深度相等', !!payload
        && JSON.stringify(payload) === JSON.stringify(A.getData()));
      chk('③b 敌意串逐字符原样还原（esc 没有转两遍）', !!payload && payload.settings.name === HOSTILE,
        payload ? { got: String(payload.settings.name).slice(0, 30), want: HOSTILE.slice(0, 30) } : null);

      var exported = t.value;
      A.closeModal();
      A.openJsonPanel('in');
      ta().value = exported;
      click('jsonload');
      chk('③b 导入先进预览（P0-B）', !!A.ui.modal && A.ui.modal.type === 'imp', A.ui.modal && A.ui.modal.type);
      importConfirm();
      chk('③b 载入成功且面板关闭', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('③b round-trip 后 data 与导出前逐字段相等',
        JSON.stringify(A.getData()) === JSON.stringify(payload),
        { now: String(A.getData().settings.name).length, was: String(payload && payload.settings && payload.settings.name).length });
      chk('③b 敌意串经 normalize 后仍逐字符相等', A.getData().settings.name === HOSTILE);

      // 恢复现场，避免污染后续步骤
      A.getData().settings.name = origName;
      A.refreshAll();
      next();
    } },

    { n: '④ 复制按钮给出人能执行的结果（剪贴板或显式 Ctrl+C 提示）', fn: function (next) {
      var A = window.__api;
      // 【v71】设置页改成「左导航 + 右内容」：数据文件卡在「数据与备份」这一格
      A.setPage('settings');A.ui.setTab='data';A.refreshAll();
      A.openJsonPanel('out');
      click('jsonsel');
      setTimeout(function () {
        var txt = toastText();
        // 提示必须**同步**落地：clipboard.writeText 在沙箱里可能永不 settle（实测），
        // 若把提示挂在它的 then/catch 上，点了按钮会一片安静。
        // 【2026-10-31·契约变更】文案加了手机口径（「（手机长按选择「复制」）」）。这里改用
        // **前缀**判定，不再钉死整串 —— 否则每次润色文案都要改测试，测试就成了文案的抄写员。
        chk('④ 复制后必定立刻给出下一步提示',
          txt === '已复制到剪贴板' || txt.indexOf('已全选，请按 Ctrl+C 复制') === 0, txt);
        var t = ta();
        chk('④ 全文已选中（无论走哪条路径，Ctrl+C 都可用）',
          !!t && t.value.length > 0 && t.selectionStart === 0 && t.selectionEnd === t.value.length,
          t ? { s: t.selectionStart, e: t.selectionEnd, len: t.value.length } : null);
        next();
      }, 260);
    } },

    // ================= B. 复制兜底的确定性验证 =================
    { n: '④b execCommand 失效 + clipboard 永不 settle → 仍须同步给出 Ctrl+C 指令', fn: function (next) {
      var A = window.__api;
      A.openJsonPanel('out');                       // 重新开面板，清掉上一步的选中态与文案
      var origExec = document.execCommand;
      var clip = navigator.clipboard;
      var origWrite = (clip && clip.writeText) ? clip.writeText : null;
      document.execCommand = function () { return false };
      if (origWrite) { try { clip.writeText = function () { return new Promise(function () { }) } } catch (e) { } }
      var before = toastText();
      click('jsonsel');
      var txt = toastText();
      const CTRLC = /^已全选，请按 Ctrl\+C 复制/;
      chk('④b 同步就给出「已全选，请按 Ctrl+C 复制」（不依赖 Promise settle）',
        CTRLC.test(txt), { toast: txt, before: before });
      var t = ta();
      chk('④b 全文已选中且有内容',
        !!t && t.value.length > 0 && t.selectionStart === 0 && t.selectionEnd === t.value.length,
        t ? { s: t.selectionStart, e: t.selectionEnd, len: t.value.length } : null);
      setTimeout(function () {
        chk('④b 300ms 后文案没被「永不 settle」的 clipboard 拖成别的样子',
          CTRLC.test(toastText()), toastText());
        document.execCommand = origExec;
        if (origWrite) { try { clip.writeText = origWrite } catch (e) { } }
        A.closeModal();
        next();
      }, 300);
    } },

    { n: '⑤ 关闭后点「导入 JSON」开粘贴面板（不走 input[type=file]）', fn: function (next) {
      var A = window.__api;
      // ④b 收尾已关掉面板；这里只为保证起点干净（关闭按钮本身由 ⑨ 覆盖）
      click('modalclose', true);
      A.closeModal();
      chk('⑤ 关闭后 ui.modal 归零', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      R.fi = 0;
      click('import');
      var m = A.ui.modal;
      chk('⑤ 导入改道 openJsonPanel("in")', !!m && m.type === 'jsonio' && m.mode === 'in', m && m.type);
      chk('⑤ 沙箱里没有退回去点 #fileInput（那正是被禁掉的东西）', R.fi === 0, R.fi);
      chk('⑤ 面板标题为「从文本载入数据」', !!m && m.title === '从文本载入数据', m && m.title);
      chk('⑤ 粘贴框初始为空', !!ta() && ta().value === '');
      chk('⑤ 有「载入」按钮', !!q('[data-act="jsonload"]'));
      next();
    } },

    { n: '⑤b in 面板粘贴空白 → 只提示，不动数据、不关面板', fn: function (next) {
      var A = window.__api;
      var before = clone(A.getData());
      ta().value = '  \n\t  ';
      click('jsonload');
      chk('⑤b 提示「请先粘贴 JSON 文本」', toastText() === '请先粘贴 JSON 文本', toastText());
      chk('⑤b 数据未被动过', JSON.stringify(A.getData()) === JSON.stringify(before));
      chk('⑤b 面板仍开着', !!A.ui.modal && A.ui.modal.type === 'jsonio');
      next();
    } },

    { n: '⑥ 无效文本：只提示，不清空现有数据、不关面板', fn: function (next) {
      var A = window.__api;
      var before = clone(A.getData());
      ta().value = '这不是 JSON';
      click('jsonload');
      chk('⑥ 提示「文本不是有效的数据 JSON」', toastText() === '文本不是有效的数据 JSON', toastText());
      chk('⑥ 数据未被清空（深比较一致）', JSON.stringify(A.getData()) === JSON.stringify(before));
      chk('⑥ 面板仍开着（可原地改文本重试）', !!A.ui.modal && A.ui.modal.type === 'jsonio', A.ui.modal && A.ui.modal.type);
      next();
    } },

    // 【2026-10-31·QA 补漏】⑥ 只覆盖了「解析不了」的文本；但**能解析、却不是本应用数据**的
    //   文本更危险：normalize 从 emptyData() 起底，会把任意对象补成「完整但为空」的数据集，
    //   于是 JSON.parse('{}') 也能"成功"，data 被静默清空并落盘，还弹「已从文本导入数据」。
    //   （这一条我起初漏了，是工程师补的 looksLikeDataDoc 守卫；现在把它钉死。）
    { n: '⑥b 能解析但「不像本应用数据」的文本：必须拒绝，绝不清空现有数据', fn: function (next) {
      var A = window.__api;
      var before = clone(A.getData());
      var rowsBefore = recCount(A.getData());
      // 覆盖 team-lead 点名的四类 + 其它同族：数组 / null / 数字 / 布尔 / 字符串 / 无组键对象 / 只有 settings
      var payloads = ['{}', '[]', 'null', '"abc"', '123', 'true', '"一段字符串"',
        '{"a":1}', '{"settings":{"name":"x"}}', '[1,2,3]', '{"foo":{"bar":1}}'];
      var bad = [];
      payloads.forEach(function (p) {
        // ⚠️ 若上一发把面板关掉了（= 守卫失效、真的导入了），必须重开面板才能继续测，
        //   否则 ta() 为 null，整个步骤会以「步骤自身抛错」告终，10 种 payload 只能报 1 条。
        if (!A.ui.modal) A.openJsonPanel('in');
        if (!ta()) { bad.push({ payload: p, note: '面板无法重开' }); return }
        ta().value = p;
        click('jsonload');
        var t = toastText();
        var same = JSON.stringify(A.getData()) === JSON.stringify(before);
        var stillOpen = !!A.ui.modal && A.ui.modal.type === 'jsonio';
        if (!(t === SHAPE_TOAST && same && stillOpen)) {
          bad.push({ payload: p, toast: t, dataUnchanged: same, panelOpen: stillOpen });
        }
      });
      chk('⑥b 十一种「能解析但不像本应用数据」的文本全部被拒且不动数据', bad.length === 0, bad);
      chk('⑥b 拒绝时提示逐字等于「' + SHAPE_TOAST + '」',
        bad.length === 0 || bad.every(function (x) { return x.toast !== SHAPE_TOAST ? false : true }),
        bad.filter(function (x) { return x.toast !== SHAPE_TOAST }).map(function (x) { return x.toast }));
      chk('⑥b 数据记录总数不变（' + rowsBefore + ' → ' + recCount(A.getData()) + '）',
        recCount(A.getData()) === rowsBefore, { before: rowsBefore, after: recCount(A.getData()) });
      chk('⑥b 十连拒之后数据与拒绝前逐字段相等', JSON.stringify(A.getData()) === JSON.stringify(before));
      if (!A.ui.modal) A.openJsonPanel('in');      // 上面可能因守卫失效被关掉，这里兜一下再断言
      chk('⑥b 十连拒之后面板仍开着', !!A.ui.modal && A.ui.modal.type === 'jsonio');
      next();
    } },

    // 【反向·别一刀切过头】team-lead 点名：一份**真实导出**（含空数据导出）必须仍然被接受。
    //   守卫只认顶层组名，所以「全部数据集都是空数组」的空数据导出应当照常导入。
    { n: '⑥c 空数据导出（所有数据集为空）必须仍被接受，不能被守卫一刀切拦掉', fn: function (next) {
      var A = window.__api;
      var saved = clone(A.getData());          // ⑥c 会把数据导成空集，结束后要恢复现场
      A.closeModal();
      var emp = A.emptyData();
      var empJson = JSON.stringify(emp, null, 2);
      A.openJsonPanel('in');
      ta().value = empJson;
      click('jsonload');
      chk('⑥c 空数据导出被接受（进入导入预览）', !!(A.ui.modal && A.ui.modal.type === 'imp'), A.ui.modal && A.ui.modal.type);
      importConfirm();
      chk('⑥c 空数据导出落地后面板关闭', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      // 【v86】不能做 JSON 全等：emptyData() 会建默认账本/账户/分类，每次调用 uid 都不同，
      //   id 必然不等（实测差异 41 vs 41 条、全部落在 id/updatedAt/deletedAt）。
      //   改为**结构相等**：顶层组与数据集键集合、每个数据集条数、每条记录的键集合，逐项比对。
      //   这样仍能守住「导入不丢组 / 不丢字段」，且与 id 生成无关。
      (function(){
        var g=A.getData(), w=A.normalize(emp), dif=[];
        function keys(o){var r=[],k;for(k in o)r.push(k);return r.sort().join(
)}
        function sig(list){
          if(!list.length)return "(空)";
          var ks=keys(list[0]);
          for(var i=1;i<list.length;i++){ if(keys(list[i])!==ks)return "字段集不一致@索引"+i }
          return "n="+list.length+" fields="+ks;
        }
        var gk=keys(g), wk=keys(w);
        if(gk!==wk)dif.push("顶层组/数据集键集合不同: got["+gk+"] want["+wk+"]");
        Object.keys(w).forEach(function(grp){
          if(dif.length>=6)return;
          if(!g[grp])return;
          Object.keys(w[grp]).forEach(function(ds){
            if(dif.length>=6)return;
            if(!(ds in g[grp])){dif.push(grp+"/"+ds+" 缺失");return}
            var sg=sig(g[grp][ds]), sw=sig(w[grp][ds]);
            if(sg!==sw)dif.push(grp+"/"+ds+": got["+sg+"] want["+sw+"]");
          });
        });
        chk('⑥c 导入结果与 normalize(emptyData()) 结构相等（键集与条数，id 除外）',
          dif.length===0, dif.join(" | "));
      })();
      chk('⑥c 空数据导出确实带顶层组名（守卫判 true）', A.looksLikeDataDoc(emp) === true);
      // 只有组键、字段不全的老数据也必须接受
      A.openJsonPanel('in');
      ta().value = JSON.stringify({ dev: { tasks: [] } });
      click('jsonload');
      chk('⑥c 「只有组键、字段不全」的老数据也被接受',
        !!(A.ui.modal && A.ui.modal.type === 'imp'), A.ui.modal && A.ui.modal.type);
      importConfirm();
      // 恢复现场：走同一条导入路径把原数据写回去，然后重开一个 in 面板给下一步用
      A.openJsonPanel('in');
      ta().value = JSON.stringify(saved);
      click('jsonload');
      importConfirm();
      chk('⑥c 现场已恢复（记录总数回到 ' + recCount(saved) + '）',
        recCount(A.getData()) === recCount(saved), { now: recCount(A.getData()), want: recCount(saved) });
      A.openJsonPanel('in');
      next();
    } },

    { n: '⑦ 有效文本：写回数据、保存、关面板', fn: function (next) {
      var A = window.__api;
      var mod = clone(A.getData());
      mod.settings = mod.settings || {};
      mod.settings.name = 'QA沙箱导入';
      ta().value = JSON.stringify(mod);
      click('jsonload');
      chk('⑦ 导入先进预览（P0-B）', !!(A.ui.modal && A.ui.modal.type === 'imp'), A.ui.modal && A.ui.modal.type);
      importConfirm();
      chk('⑦ 数据已按文本载入（settings.name 变更）', A.getData().settings.name === 'QA沙箱导入', A.getData().settings.name);
      chk('⑦ 提示「已导入」（并指出可回滚）', /^(已导入|已覆盖导入)/.test(toastText()), toastText());
      chk('⑦ 面板已关闭', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      next();
    } },

    // ================= C. 「下载文件」按钮（原来完全没测）=================
    { n: '⑦b 面板里的「下载文件」：不静默失败，并指向「全选复制」', fn: function (next) {
      var A = window.__api;
      A.openJsonPanel('out');
      dlHits.length = 0;
      click('jsondl');
      chk('⑦b 确实触发了一条 <a download>', dlHits.length === 1, dlHits);
      chk('⑦b 提示点明「可能被拦 → 用全选复制」', /全选复制/.test(toastText()), toastText());
      chk('⑦b 提示是中文，没有把英文异常原文抛给用户', !ENGLISH_LEAK.test(toastText()), toastText());
      A.closeModal();
      next();
    } },

    // ================= 三个文件入口（核心 Bug）=================
    { n: '⑧ 沙箱里点「选择数据文件」：捕获 SecurityError 并开文本面板（不炸）', fn: function (next) {
      var A = window.__api;
      click('pickfile');
      setTimeout(function () {
        var m = A.ui.modal, t = toastText();
        chk('⑧ 选择数据文件失败后自动开「数据中转」面板（in）', !!m && m.type === 'jsonio' && m.mode === 'in', m && m.type);
        chk('⑧ 提示逐字等于「' + SBX_TOAST + '」（与 fsErrRoute 沙箱分支同一句，不另造说法）',
          t === SBX_TOAST, t);
        chk('⑧ 提示里没有英文异常原文（不再把 showSaveFilePicker 抛给用户）', !ENGLISH_LEAK.test(t), t);
        next();
      }, 400);
    } },
    { n: '⑨ 沙箱里点「导出 JSON」：改道文本面板（out），不谎报成功', fn: function (next) {
      var A = window.__api;
      click('modalclose');
      dlHits.length = 0;
      click('export');
      setTimeout(function () {
        var m = A.ui.modal, t = toastText();
        chk('⑨ 导出改道「数据中转」面板（out）', !!m && m.type === 'jsonio' && m.mode === 'out', m && m.type);
        chk('⑨ 提示里没有英文异常原文', !ENGLISH_LEAK.test(t), t);
        chk('⑨ 导出没有偷偷走 <a download> 冒充成功', dlHits.length === 0, dlHits);
        next();
      }, 400);
    } },
    { n: '⑩ [v87] 旧入口已合并不是藏起来：connect / openfile / backup 三个 data-act 都不该再渲染', fn: function (next) {
      // 本步只做反向检查，不关面板（⑨ 留下的面板由 ⑪ 开头自己收）
      var A = window.__api;
      var gone = ['connect', 'openfile', 'backup'].filter(function (a) { return !!q('[data-act="' + a + '"]') });
      chk('⑩ 三个旧入口的 data-act 全部消失（不是 display:none，是根本不渲染）', gone.length === 0, gone);
      var one = document.querySelectorAll('[data-act="pickfile"]');
      chk('⑩ 合并后的入口恰一个，且文案是「选择数据文件」',
        one.length === 1 && /选择数据文件/.test(one[0].textContent || ''), one.length);
      next();
    } },
    { n: '⑪ 用户点「取消」（AbortError）必须静默：不弹提示、不开面板', fn: function (next) {
      var A = window.__api;
      click('modalclose');
      var before = toastText();
      var beforeShow = q('#toast').className;
      A.fsErrRoute('in', { name: 'AbortError', message: 'The user aborted a request.' });
      chk('⑪ 取消后没有开任何面板', A.ui.modal === null, A.ui.modal && A.ui.modal.type);
      chk('⑪ 取消后 toast 文案未变（静默）', toastText() === before, { before: before, after: toastText() });
      chk('⑪ 取消后 toast 显示态未变', q('#toast').className === beforeShow);
      next();
    } },
    { n: '⑫ 兜底：面板重渲染时保住已粘贴文本（不因 refreshAll 丢输入）', fn: function (next) {
      var A = window.__api;
      A.openJsonPanel('in');
      ta().value = '{"settings":{"name":"草稿"}}';
      var before = JSON.stringify(A.getData());
      A.refreshAll();            // 面板打开期间发生的重渲染
      var t = ta();
      chk('⑫ refreshAll 后草稿仍在', !!t && t.value === '{"settings":{"name":"草稿"}}', t && t.value.slice(0, 40));
      chk('⑫ refreshAll 后模式仍是 in（没串到 out 面板）', !!A.ui.modal && A.ui.modal.mode === 'in', A.ui.modal && A.ui.modal.mode);
      chk('⑫ refreshAll 没有顺手把草稿当数据写进去', JSON.stringify(A.getData()) === before);
      // 连续再刷一次，确认草稿不是靠「只重建一次」侥幸留住的
      A.refreshAll(); A.refreshAll();
      chk('⑫ 连续 refreshAll 三次后草稿仍在', !!ta() && ta().value === '{"settings":{"name":"草稿"}}', ta() && ta().value.slice(0, 40));
      A.closeModal();
      next();
    } },

    // ================= D. 分类矩阵（子框架内口径）=================
    { n: '⑫b 错误分类矩阵（子框架内）', fn: function (next) {
      var A = window.__api;
      var a = A.fsErrInfo({ name: 'SecurityError', message: "Failed to execute 'showSaveFilePicker' on 'Window': Sandboxed documents aren't allowed to show a file picker." });
      chk('⑫b-a 含 Sandboxed 文案 → sandbox', a.kind === 'sandbox', a);
      var b = A.fsErrInfo({ name: 'SecurityError', message: "Failed to execute 'showSaveFilePicker' on 'Window': Cross origin sub frames aren't allowed to show a file picker." });
      chk('⑫b-b 含 Cross origin 文案 → sandbox（实测变体）', b.kind === 'sandbox', b);
      var c = A.fsErrInfo({ name: 'SecurityError', message: 'Blocked by policy' });
      chk('⑫b-c 无关键词的 SecurityError，但在子框架里 → sandbox（走 inSandbox 兜底）', c.kind === 'sandbox', c);
      var e = A.fsErrInfo({ name: 'AbortError', message: 'The user aborted a request.' });
      chk('⑫b-d AbortError 优先于一切 → abort 且 msg 非空',
        e.kind === 'abort' && typeof e.msg === 'string' && e.msg.length > 0, e);
      var f = A.fsErrInfo({ name: 'NotAllowedError', message: 'denied' });
      chk('⑫b-e 非 SecurityError → other 且保留原始 message', f.kind === 'other' && /denied/.test(f.msg), f);
      next();
    } },

    // ================= E. 现实锚点：真实浏览器文案的分类 =================
    { n: '⑭ 真实浏览器给出的拒绝原因，都必须被判成 sandbox', fn: function (next) {
      var A = window.__api;
      // 【v87】入口合并后只剩一个真入口 → 真实拒绝最多 1 条。
      //   覆盖强度下降是合并的必然代价，已由 mut30_dyn 的 K1（沙箱谎报回归）补回。
      chk('⑭ 唯一的文件入口确实被真实浏览器拒绝了（捕获到 ≥1 条）', R.real.length >= 1, R.real.length);
      chk('⑭ 拒绝类型是 SecurityError（不是同步抛错、不是 AbortError）',
        R.real.every(function (r) { return r.name === 'SecurityError' }), R.real.map(function (r) { return r.name }));
      var kinds = R.real.map(function (r) { return A.fsErrInfo({ name: r.name, message: r.message }).kind });
      chk('⑭ 真实文案逐个分类结果都是 sandbox（不是靠合成字符串蒙过）',
        kinds.length >= 1 && kinds.every(function (k) { return k === 'sandbox' }), kinds);
      next();
    } },

    { n: '⑬ 全程无未捕获异常', fn: function (next) {
      chk('⑬ 无 unhandledrejection / 未捕获 error', unhandled.length === 0, unhandled);
      next();
    } }
  ];

  var i = 0;
  function runNext() {
    if (i >= plan.length) { report(); return }
    var st = plan[i++];
    var moved = false;
    var next = function (cont) {
      if (moved) return;
      moved = true;
      if (cont === false) { report(); return }
      setTimeout(runNext, 30);
    };
    try { st.fn(next) } catch (e) { chk(st.n + '（步骤自身抛错）', false, e.message); report() }
  }
  function report() {
    R.sandboxed = (window.self !== window.top);
    try { parent.postMessage('__QA_SANDBOX__' + JSON.stringify(R), '*') } catch (e) { }
  }
  var t0 = 0;
  (function boot() {
    if (window.__qaReady && window.__api) { setTimeout(runNext, 120); return }
    if (t0++ > 400) { chk('页面已 boot（__qaReady）', false, 'timeout at probe boot'); report(); return }
    setTimeout(boot, 20);
  })();
})();
