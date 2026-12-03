// _qa/v86_probe.js —— 【v86·新体系】行为层探针：视图体系 / 键隔离 / 形态残留
// 由 mut35_dyn.js 注入到应用副本；结果写成 JSON 节点（id 见 WRITER，勿在本文件写出该 id 字面量，
//   否则 dump-dom 的提取正则会先命中这行注释）。
'use strict';
(function () {
  window.__probe = {
    v86: function () {
      var A = window.__api, R = {};
      var page = document.getElementById('ntPage');

      function findView(pid, key) {
        var out = null;
        A.PAGES.forEach(function (p) {
          if (p.id !== pid) return;
          (p.views || []).forEach(function (v) { if (v.key === key) out = v });
        });
        return out;
      }
      function go(pid, key) {
        A.ui.page = pid;
        A.ui.tab[pid] = key;
        A.refreshAll();
      }

      // ---- 1. 形态残留：DOM 里不得有任何 data-vmode 控件 ----
      R.vmodeEls = document.querySelectorAll('[data-vmode]').length;

      // ---- 2. 遍历全部视图：渲染器签名 + 空白 + 脏词 ----
      R.total = 0;
      R.sig = {};
      R.blank = [];
      R.dirty = [];
      R.threw = [];
      A.PAGES.forEach(function (p) {
        (p.views || []).forEach(function (v) {
          R.total++;
          var k = p.id + '/' + v.key;
          try {
            go(p.id, v.key);
            var txt = (page.textContent || '');
            var sig = {
              table: !!page.querySelector('table'),
              col: !!page.querySelector('.nt-col'),
              card: !!page.querySelector('.gl-card'),
              cal: !!page.querySelector('.nt-cal'),
              li: !!page.querySelector('.nt-li') && !page.querySelector('table')
            };
            R.sig[k] = sig;
            if (txt.replace(/\s/g, '').length < 10) R.blank.push(k);
            if (/undefined|NaN|\[object Object\]/.test(txt)) R.dirty.push(k);
          } catch (e) {
            R.threw.push(k + ' :: ' + (e && e.message));
          }
        });
      });

      // ---- 3. vcfg 跨视图隔离：给 library 配列，qa 不得跟着变 ----
      try {
        var vLib = findView('library', 'lib_tbl');
        var vQa = findView('qa', 'qa_tbl');
        R.found = !!vLib && !!vQa;
        if (R.found) {
          var beforeQa = A.vcfgOf(vQa).cols;
          A.setVcfg(vLib, { cols: ['kind', 'status'] });
          R.cfgLib = A.vcfgOf(vLib).cols;
          R.cfgQa = A.vcfgOf(vQa).cols;
          R.cfgQaBefore = beforeQa;
          R.cfgIso = JSON.stringify(R.cfgLib) !== JSON.stringify(R.cfgQa);
        }
      } catch (e) { R.cfgErr = e && e.message }

      // ---- 4. vfilterKey 页隔离（纯函数口径：同名 key 在不同页必须不同键）----
      try {
        A.ui.page = 'library';
        var ka = A.vfilterKey({ key: 'x' });
        A.ui.page = 'quality';
        var kb = A.vfilterKey({ key: 'x' });
        R.kA = ka; R.kB = kb;
        R.filterIso = ka !== kb && ka !== '';
      } catch (e) { R.filterErr = e && e.message }

      // ---- 5. 三视图签名抽查：11 模块的 _brd/_gal 必须出对应 DOM（v93 起日历/时间线视图已删） ----
      R.sigBad = [];
      ['action', 'task', 'habit', 'level', 'quality', 'achieve', 'ending',
        'library', 'knowledge', 'qa', 'content'].forEach(function (pid) {
        // 【v123】角色属性示例已清空：空数据集不验卡片签名
        if (pid === 'quality' && (!A.data.quality || !A.data.quality.items.length)) return;
        // 【v124】content 主题页删看板：只验表格与画廊
        if (pid === 'content') {
          var ct = R.sig['content/cnt_tbl'], cg = R.sig['content/cnt_gal'];
          if (!ct) R.sigBad.push('content/cnt_tbl:未渲染');
          else if (!ct.table) R.sigBad.push('content/cnt_tbl:缺 .nt-tbl');
          if (!cg) R.sigBad.push('content/cnt_gal:未渲染');
          else if (!cg.card) R.sigBad.push('content/cnt_gal:缺 .gl-card');
          return;
        }
        // 【v116】habit 没有看板视图：只验画廊签名
        if (pid === 'habit') {
          var sg = R.sig['habit/hab_gal'];
          if (!sg) R.sigBad.push('habit/hab_gal:未渲染');
          else if (!sg.card) R.sigBad.push('habit/hab_gal:缺 .gl-card');
          return;
        }
        var vs = [];
        A.pages = null;
        A.PAGES.forEach(function (p) { if (p.id === pid) vs = p.views || [] });
        var pre = null;
        vs.forEach(function (v) { if (/_tbl$/.test(v.key)) pre = v.key.slice(0, -4) });
        if (!pre) { R.sigBad.push(pid + ':无 _tbl'); return }
        [['_brd', 'col'], ['_gal', 'card']].forEach(function (t) {
          var k = pid + '/' + pre + t[0];
          var s = R.sig[k];
          if (!s) { R.sigBad.push(k + ':未渲染'); return }
          if (!s[t[1]]) R.sigBad.push(k + ':缺 .' + ({ col: 'nt-col', card: 'gl-card', cal: 'nt-cal', li: 'nt-li' })[t[1]]);
        });
      });

      return R;
    }
  };
})();
