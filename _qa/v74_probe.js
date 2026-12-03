// _qa/v74_probe.js —— 【v74·桌面小组件快照】独立探针
// 注意：本文件在 boot **之前**就被注入，所以 __api 必须惰性读取（A()），不能开头缓存。
(function () {
  function A() { return window.__api }
  function SNAP() { return A().widgetSnapshot() }
  function J(x) { return JSON.stringify(x) }

  function entry(id, amount) {
    return { id: id, date: A().todayStr(), dir: 'out', amount: amount, accountId: '', toAccountId: '',
      ledgerId: '', categoryId: '', note: '', src: '手动', time: '', createdAt: 1, updatedAt: 1, deletedAt: '' };
  }

  window.__v74probe = {
    // ① 信封与四卡齐备
    meta: function () {
      var s = SNAP();
      var keys = s ? Object.keys(s).sort() : [];
      return {
        isObj: !!s && typeof s === 'object',
        v: s && s.v,
        hasGen: !!(s && typeof s.generatedAt === 'number' && s.generatedAt > 0),
        dateOk: !!(s && /^\d{4}-\d{2}-\d{2}$/.test(s.date)),
        timeOk: !!(s && /^\d{2}:\d{2}$/.test(s.time)),
        keys: keys,
        cards: {
          billing: !!(s && s.billing), today: !!(s && s.today), routine: !!(s && s.routine),
          countdown: (s && s.countdown === null) ? 'null' : (s && s.countdown ? 'obj' : 'MISSING')
        },
        len: s ? J(s).length : -1
      };
    },

    // ② 金额：全部整数分，且与手算同源
    money: function () {
      var s = SNAP();
      var b = s.billing || {};
      var ints = ['monthOut', 'monthIn', 'todayOut', 'todayIn', 'balance'].every(function (k) {
        return typeof b[k] === 'number' && isFinite(b[k]) && b[k] === Math.round(b[k]);
      });
      var m = A().monthTotals(A().billRowsOfMonth(String(s.date).slice(0, 7)));
      var d = A().billDayTotals(s.date);
      return {
        ints: ints, billing: b,
        wantOut: m.out, wantIn: m.in, wantTodayOut: d.out, wantTodayIn: d.in,
        match: (b.monthOut === m.out && b.monthIn === m.in && b.todayOut === d.out && b.todayIn === d.in),
        balanceMatch: (b.balance === A().acctBalanceAll()),
        topOk: (b.topAcct === null) || (b.topAcct && typeof b.topAcct.name === 'string' && b.topAcct.name.length <= 24)
      };
    },

    // ③ 不跟 UI 状态：翻月 / 搜索都不许改变快照
    indep: function () {
      var before = SNAP();
      A().ui.bm = '2020-01';
      A().ui.search = 'zzzzzz';
      A().refreshAll();
      var after = SNAP();
      A().ui.bm = '';
      A().ui.search = '';
      A().refreshAll();
      return {
        monthBefore: before.billing && before.billing.month,
        monthAfter: after.billing && after.billing.month,
        outBefore: before.billing && before.billing.monthOut,
        outAfter: after.billing && after.billing.monthOut,
        actBefore: before.today && before.today.actions,
        actAfter: after.today && after.today.actions,
        todayOutBefore: before.billing && before.billing.todayOut,
        todayOutAfter: after.billing && after.billing.todayOut
      };
    },

    // ④ 倒计时：每年折算 + 2/29 平年退 2/28 + after
    cd: function () {
      var today = A().todayStr();
      var keep = A().data.countdown.items;
      A().data.countdown.items = [{ id: '__qa_cd', date: '1996-02-29', repeat: '每年', name: '测试纪念日', createdAt: 1, updatedAt: 1, deletedAt: '' }];
      var n = A().anniversaryNearest(today);
      var s = SNAP();
      A().data.countdown.items = keep;
      return {
        today: today,
        found: !!n,
        name: n && n.r && n.r.name,
        next: n && n.t && n.t.date,
        diff: n && n.t && n.t.diff,
        after: n && n.after,
        repeat: n && n.t && n.t.repeat,
        cardNext: s.countdown && s.countdown.nextDate
      };
    },

    // ⑤ 作息：进行中 / 下一个 / 已结束（临时换成只含两条的自造表，测完原样还回去）
    routine: function () {
      var today = A().todayStr(), pid = '__qa_plan';
      var keepPlans = A().data.routine.plans, keepItems = A().data.routine.items;
      A().data.routine.plans = [{ id: pid, name: '测试作息', dayType: '每天', order: 0, createdAt: 1, updatedAt: 1, deletedAt: '' }];
      A().data.routine.items = [
        { id: '__qa_i1', planId: pid, title: '晨间', startTime: '08:00', endTime: '08:20', habitId: '', createdAt: 1, updatedAt: 1, deletedAt: '' },
        { id: '__qa_i2', planId: pid, title: '深夜', startTime: '23:00', endTime: '23:30', habitId: '', createdAt: 1, updatedAt: 1, deletedAt: '' }
      ];
      var run = A().routineSlotNow(today, '08:05');
      var after = A().routineSlotNow(today, '23:50');
      var mid = A().routineSlotNow(today, '12:00');
      A().data.routine.plans = keepPlans;
      A().data.routine.items = keepItems;
      return {
        runState: run.state, runTitle: run.current && run.current.title, runEnd: run.current && run.current.end,
        runNextStart: run.next && run.next.start,
        afterState: after.state, afterHasCur: !!after.current, afterNextDate: after.next && after.next.date,
        midState: mid.state, midNextStart: mid.next && mid.next.start, midInMin: mid.next && mid.next.inMin
      };
    },

    // ⑥ 推送：启动就推 / 内容不变不重推 / 变了才推
    push: function () {
      var n0 = (window.__pushes || []).length;
      A().widgetPublish('settle');            // 先把 lastJson 对齐到当前数据（前面的段改过又还原）
      var n1 = (window.__pushes || []).length;
      A().widgetPublish('again');             // 数据没变 → 不该再推
      var n2 = (window.__pushes || []).length;
      A().data.billing.entries.push(entry('__qa_e1', 123));
      A().widgetPublish('changed');
      var n3 = (window.__pushes || []).length;
      A().data.billing.entries.pop();
      A().widgetPublish('restored');
      var n4 = (window.__pushes || []).length;
      var last = (window.__pushes || [])[(window.__pushes || []).length - 1] || '';
      var cur = J(SNAP());
      return {
        boot: n0, settle: n1, again: n2, changed: n3, restored: n4,
        sameAsCurrent: last === cur, lastLen: last.length, curLen: cur.length
      };
    },

    // ⑦ 宿主缺失 / 宿主抛错 → 静默，绝不外泄
    //   ⚠️ 每次调用前都先塞一条临时流水：否则内容与上次推送相同，会被去重**短路**，
    //      宿主根本不会被调用 —— 那样这条断言就是空转的（实测踩过）。
    host: function () {
      var out = {};
      var keep = window.WBWidget;
      var e1 = entry('__qa_h1', 7);
      try { delete window.WBWidget } catch (e) { window.WBWidget = undefined }
      A().data.billing.entries.push(e1);
      try { A().widgetPublish('nohost'); out.silent = true } catch (e) { out.silent = false }
      A().data.billing.entries.pop();
      window.WBWidget = { publish: function () { throw new Error('boom') } };
      A().data.billing.entries.push(e1);
      try { A().widgetPublish('boom'); out.throwSafe = true } catch (e) { out.throwSafe = false }
      A().data.billing.entries.pop();
      window.WBWidget = keep;
      return out;
    },

    // ⑧ 单卡隔离：把账户数组打成 null，只许 billing 变 null
    isolation: function () {
      var keep = A().data.billing.accounts;
      var s = null, err = '';
      try {
        A().data.billing.accounts = null;
        s = A().widgetSnapshot();
      } catch (e) { err = e.message }
      A().data.billing.accounts = keep;
      return { err: err, gotObj: !!s, billing: !!(s && s.billing), today: !!(s && s.today), routine: !!(s && s.routine) };
    },

    // ⑨ 体积
    wire: function () {
      var txt = J(SNAP());
      return { len: txt.length, under2k: txt.length < 2048 };
    }
  };
})();
