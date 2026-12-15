// _qa/contrast_probe.js — v136.4 真实渲染对比度扫描探针。
// 扫描每个主题/每个页面中可见文本节点的计算颜色与有效背景，
// 按 WCAG AA 阈值（普通 4.5、大号文字 3.0）报告失败项。
(function () {
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)) }
  function parseColor(s) {
    s = String(s || '').trim();
    if (!s || s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    var m = s.match(/^rgba?\(([^)]+)\)$/);
    if (!m) return null;
    var p = m[1].split(',').map(function (x) { return parseFloat(x) });
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  function lum(c) { return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b) }
  function ratio(a, b) {
    var l1 = lum(a), l2 = lum(b);
    if (l1 < l2) { var t = l1; l1 = l2; l2 = t }
    return (l1 + 0.05) / (l2 + 0.05);
  }
  function over(fg, bg) {
    var a = fg.a == null ? 1 : fg.a;
    return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
  }
  function visible(el) {
    if (!el || !el.getClientRects || el.getClientRects().length === 0) return false;
    if (el.closest('[hidden], [aria-hidden="true"]')) return false;
    var s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    return true;
  }
  function hasOpacity(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (Number(getComputedStyle(n).opacity) < 1) return true;
    }
    return false;
  }
  function effectiveBg(el) {
    var layers = [];
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null;
      var c = parseColor(s.backgroundColor);
      if (!c) return null;
      if (c.a > 0) layers.push(c);
      if (c.a >= 1) break;
    }
    var bg = { r: 255, g: 255, b: 255, a: 1 };
    for (var i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return bg;
  }
  function fontIsLarge(el) {
    var s = getComputedStyle(el);
    var px = parseFloat(s.fontSize) || 14;
    var weight = parseInt(s.fontWeight, 10) || 400;
    return px >= 24 || (px >= 18.66 && weight >= 700);
  }
  function scanPage(pageId) {
    var api = window.__api;
    api.setPage(pageId);
    if (typeof api.refreshAll === 'function') api.refreshAll();
    var failures = [], seen = {};
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      var text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      var el = node.parentElement;
      if (!el) continue;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION|TEXTAREA|SELECT)$/.test(el.tagName)) continue;
      if (!visible(el) || hasOpacity(el)) continue;
      var cs = getComputedStyle(el);
      var fg = parseColor(cs.color);
      if (!fg || fg.a === 0) continue;
      var bg = effectiveBg(el);
      if (!bg) continue;
      fg = over(fg, bg);
      var r = ratio(fg, bg);
      var need = fontIsLarge(el) ? 3.0 : 4.5;
      if (r + 0.01 < need) {
        var key = pageId + '|' + cs.color + '|' + bg.r + ',' + bg.g + ',' + bg.b + '|' + need;
        if (seen[key]) continue;
        seen[key] = 1;
        failures.push({
          page: pageId,
          text: text.slice(0, 32),
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 40),
          color: cs.color,
          bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')',
          ratio: Math.round(r * 100) / 100,
          need: need
        });
      }
    }
    return failures;
  }
  function scanTheme(theme) {
    window.__api.setThemePref(theme);
    var pages = (window.__api.PAGES || []).map(function (p) { return p.id }).filter(Boolean);
    if (!pages.length) pages = ['home'];
    var failures = [], perPage = {};
    pages.forEach(function (id) {
      try {
        var f = scanPage(id);
        perPage[id] = f.length;
        failures = failures.concat(f);
      } catch (e) {
        perPage[id] = 'ERR:' + e.message;
      }
    });
    return { theme: theme, pages: pages.length, perPage: perPage, failures: failures };
  }
  window.__contrastProbe = { scanTheme: scanTheme };
})();
