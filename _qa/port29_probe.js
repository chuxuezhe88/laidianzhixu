// _qa/port29_probe.js —— 【v84】复盘五视图 / 趋势聚合 / 年报自动建 的运行时探针
// 口径：只验「算出来的数」与「渲染出来的东西」，不看源码长什么样（那是 data.js 的活）。
(function () {
  function A() { return window.__api }
  function $(s, r) { return (r || document).querySelector(s) }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)) }
  function tx(e) { return (e && e.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') }

  function views() {
    var api = A(), p = null, R = {};
    api.PAGES.forEach(function (x) { if (x.id === 'report') p = x });
    R.keys = p ? p.views.map(function (v) { return v.key }) : [];
    R.labels = p ? p.views.map(function (v) { return v.label }) : [];
    R.trendDs = p ? (p.views.filter(function (v) { return v.key === 'rtrend' })[0] || {}).ds : 'x';
    R.trendNoNew = p ? !!(p.views.filter(function (v) { return v.key === 'rtrend' })[0] || {}).noNew : false;
    return R;
  }

  // 趋势视图的工具栏：筛选 / 形态 / 列配置 / 新建 四样都不该出现
  function gates() {
    var api = A(), R = {};
    api.ui.page = 'report';
    api.ui.tab.report = 'rtrend';
    api.refreshAll();
    var page = $('#ntPage') || document.body;
    R.hasFilter = !!$('[data-vfilter]', page);
    R.hasMode = !!$('[data-vmode]', page);
    R.hasVcfg = !!$('[data-vcfg]', page);
    R.hasNew = !!$('[data-act="new"]', page);
    R.hasQuick = !!$('[data-act="quick"]', page);
    R.chips = $$('[data-act="rgran"]', page).length;
    R.hasSvg = $$('svg', page).length;
    R.text = tx(page).slice(0, 120);
    return R;
  }

  function buckets() {
    var api = A(), R = {};
    ['day', 'week', 'month', 'year'].forEach(function (g) {
      R[g] = api.reportBuckets(g).length;
    });
    return R;
  }

  // 造一份可控数据，验三条口径
  function seed() {
    var api = A(), d = api.data, td = api.todayStr();
    d.report.pomodoro = [
      { id: 'q1', date: td, minutes: 25 },
      { id: 'q2', date: td, minutes: 35 },
      // 越界样本要放到**所有**窗口之外：-400 天仍在「近 5 年」里，验不出年份窗口
      { id: 'q3', date: api.addDays(td, -2500), minutes: 999 }
    ];
    d.dev.tasks = [
      { id: 't1', title: 'A', status: '已完成', completedAt: td },
      { id: 't2', title: 'B', status: '已完成', completedAt: api.addDays(td, -1) },
      { id: 't3', title: 'C', status: '待办' }                    // 未完成：不计数
    ];
    d.habit.logs = [
      { id: 'l1', habitId: 'h1', date: td },
      { id: 'l2', habitId: 'h1', date: api.addDays(td, -1) },
      { id: 'l3', habitId: 'h1', date: td }          // 【v108】无档位，三条都计数
    ];
    api.refreshAll();
    return true;
  }

  function sums() {
    var api = A(), R = {};
    ['day', 'week', 'month', 'year'].forEach(function (g) {
      var d = api.reportSeries(g), s = [0, 0, 0];
      d.series.forEach(function (se, i) { se.values.forEach(function (v) { s[i] += v }) });
      R[g] = s;
    });
    return R;
  }

  // 空库：不画图、不出现 NaN、给空态文案
  function empty() {
    var api = A(), R = {};
    api.data.report.pomodoro = [];
    api.data.dev.tasks = [];
    api.data.habit.logs = [];
    api.refreshAll();
    var h = api.reportStatHTML({ key: 'rtrend' });
    R.hasHint = h.indexOf('还没有') >= 0;
    R.hasSvg = h.indexOf('<svg') >= 0;
    R.hasNaN = h.indexOf('NaN') >= 0;
    R.hasUndef = h.indexOf('undefined') >= 0;
    return R;
  }

  // 年报：自动建 1 条 / 幂等 / 墓碑不复活
  function yearly() {
    var api = A(), d = api.data, y = String(new Date().getFullYear()), R = {};
    d.report.yearly = [];
    api.ensureAutoReports();
    var mine = function () { return d.report.yearly.filter(function (x) { return String(x.year) === y }) };
    R.built = mine().length;
    R.title = mine()[0] ? mine()[0].title : '';
    R.hasSample = !!(mine()[0] && mine()[0].sample);
    api.ensureAutoReports();
    R.again = mine().length;
    // 墓碑：删掉后不该被自动复活（rawList 仍看得见墓碑）
    if (mine()[0]) { mine()[0].deletedAt = '2026-01-01 00:00:00' }
    api.ensureYearReport();
    R.afterTomb = mine().filter(function (x) { return !x.deletedAt }).length;
    return R;
  }

  window.__port29probe = { views: views, gates: gates, buckets: buckets, seed: seed, sums: sums, empty: empty, yearly: yearly };
})();
