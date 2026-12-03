// _qa/port28_probe.js —— 【2026-10-28·偏好收敛】主题只剩深色
// 口径：不只看属性，还要算 --tx / --bg 的真实对比度 ——
//   深色最常见的事故是「属性写成 dark 了但令牌块没生效」，只查属性会全绿。
(function () {
  function A() { return window.__api }
  function $(sel, root) { return (root || document).querySelector(sel) }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)) }
  function tx(el) { return (el && el.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') }

  function hex2rgb(h) {
    h = String(h || '').trim();
    if (h.charAt(0) === '#') {
      h = h.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
    var m = h.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var a = m[1].split(',').map(function (x) { return parseFloat(x) });
    return { r: a[0], g: a[1], b: a[2] };
  }
  function lum(c) {
    function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }
  function contrast(fg, bg) {
    var L1 = lum(fg), L2 = lum(bg);
    if (L1 < L2) { var t = L1; L1 = L2; L2 = t }
    return Math.round(((L1 + 0.05) / (L2 + 0.05)) * 100) / 100;
  }
  function token(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() }
  function pair() {
    var bg = hex2rgb(token('--bg')), tx0 = hex2rgb(token('--tx'));
    if (!bg || !tx0) return { err: 'needs --bg/--tx', bg: token('--bg'), tx: token('--tx') };
    return { bgToken: token('--bg'), txToken: token('--tx'), bgLum: Math.round(lum(bg) * 1000) / 1000, ratio: contrast(tx0, bg) };
  }

  // 首帧属性 + 固定值 + 令牌
  function darkChecks() {
    var api = A(), R = {};
    R.hasThemeApi = typeof api.getTheme === 'function';
    R.firstFrameAttr = document.documentElement.getAttribute('data-theme');
    R.firstFrameAp = document.documentElement.getAttribute('data-appearance');
    R.getTheme = api.getTheme();
    R.pair = pair();
    R.colorScheme = getComputedStyle(document.documentElement).colorScheme;
    // 系统偏好不该再影响结果：探针跑在 headless，prefers-color-scheme 可读但不应被使用
    R.mqReadable = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)'));
    return R;
  }

  // 偏好页：主题卡只剩一张、只读、且没有浅色/跟随系统
  function uiChecks() {
    var api = A(), R = {};
    // 【v71】设置页左导航：旧 'pref' 页的主题/外观卡并入「外观」格
    api.ui.setTab = 'appear';
    api.setPage('settings');
    api.ui.tab.settings = 'set';
    api.refreshAll();
    var page = $('#ntPage') || document.body;
    var cards = $$('.theme-opt', page);
    R.cardCount = cards.length;
    R.cardTexts = cards.map(tx);
    R.buttonCount = $$('button.theme-opt', page).length;
    R.highlighted = $$('.theme-opt.on', page).length;
    R.cardHasDark = cards.some(function (e) { return tx(e).indexOf('深色') >= 0 });
    R.cardHasLight = cards.some(function (e) { return tx(e).indexOf('浅色') >= 0 });
    R.cardHasSystem = cards.some(function (e) { return tx(e).indexOf('跟随系统') >= 0 });
    // 「颜色」标题 + 跟随系统说明；旧的「当前只提供深色」不应再出现
    R.headColor = tx(page).indexOf('颜色') >= 0;
    R.hintAuto = tx(page).indexOf('随操作系统的亮色') >= 0;
    R.hintOnlyDark = tx(page).indexOf('界面固定深色') >= 0;
    R.ariaCount = cards.filter(function (e) { return e.getAttribute('aria-pressed') !== null }).length;
    R.bad = (function () {
      var t = tx(page), out = [];
      ['undefined', 'NaN', '[object Object]'].forEach(function (k) { if (t.indexOf(k) >= 0) out.push(k) });
      return out;
    })();
    return R;
  }

  // 颜色三档的真切换：点卡片 → 读 attribute；auto 与 matchMedia 推导值对齐
  function themeSwitch() {
    var api = A(), R = {};
    function attr() { return document.documentElement.getAttribute('data-theme') }
    function pick(v) {
      var b = document.querySelector('.theme-opt[data-v="' + v + '"]');
      if (!b) return null;
      b.click();
      return attr();
    }
    R.toLight = pick('light');
    R.pairLight = pair();                  // 浅色下的真实令牌对比度
    R.toDark = pick('dark');
    R.pairDark = pair();
    var sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    R.toAuto = pick('auto');
    R.expectAuto = sysDark ? 'dark' : 'light';
    R.onCount = document.querySelectorAll('.theme-opt.on').length;
    // 收尾：恢复深色，别影响后续检查
    api.setThemePref('dark');
    return R;
  }

  function meta() {
    return { themeAttr: document.documentElement.getAttribute('data-theme'), appAttr: document.documentElement.getAttribute('data-appearance') };
  }

  window.__port28probe = { darkChecks: darkChecks, uiChecks: uiChecks, themeSwitch: themeSwitch, meta: meta, pair: pair };
})();
