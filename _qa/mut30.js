// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut30.js —— 【2026-10-31·内嵌预览兜底】静态变异自证
// 目的：证明 data.js 的 T16 段是真断言 —— 把每条「不能退化」的实现逐个改坏，
//   看对应的 T16 断言是否真的变红。改不红的就是等价变异体/假断言，必须报出来。
// 用法：node _qa/mut30.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const realRead = fs.readFileSync.bind(fs);
const real = realRead(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 60));
  return src.split(from).join(to);
}

const mutations = [
  // 【重点】这条**按预期存活**：它就是为了量化 data.js 的盲区。
  //   原因：T16.3b 把 fsErrInfo 用 new Function 独立编译，编译时 inSandbox 不存在
  //   → 函数里 `typeof inSandbox==='function'` 为假 → inFrame 恒为 true
  //   → 任何 SecurityError 都会被判成 sandbox。于是去掉 /cross.?origin/i 之后它照样通过。
  //   也就是说：T16.3b 看起来在守这条放宽，其实什么都没守住（等价变异体逃逸）。
  //   真正能咬住这条的只有「顶层窗口口径」——见 _qa/sandbox_static.js 的 1.2 与
  //   _qa/mut30_dyn.js 的 D9（跑 sandbox_top.js ⑥-b）。
  { n: 'S1 fsErrInfo 去掉 /cross.?origin/i（真实沙箱的变体文案会退回 other）',
    expectSurvive: true,
    apply: function (src) {
      return rep(src,
        "if(/sandbox/i.test(message)||/cross.?origin/i.test(message)){",
        "if(/sandbox/i.test(message)){");
    } },

  { n: 'S2 jsonPanelBodyHTML 的 out 分支去掉 esc()（数据里的 < / & 会破坏结构）',
    apply: function (src) {
      return rep(src,
        "+' style=\"'+JSONIO_TA_STYLE+'\">'+esc(JSON.stringify(data,null,2))+'</textarea>';",
        "+' style=\"'+JSONIO_TA_STYLE+'\">'+JSON.stringify(data,null,2)+'</textarea>';");
    },
    expect: ['T16.11'] },

  // 【2026-10-31·契约变更】fsErrRoute 的 abort 分支由 `if(...)return;` 改成显式块。
  // 锚点用正则匹配整块，不钉注释文本（注释会改，形态不会）。
  { n: 'S3 fsErrRoute 删掉 abort 早退（用户点取消也会被当成故障弹提示）',
    apply: function (src) {
      const blk = /if\(info\.kind==='abort'\)\{[\s\S]{0,300}?return;\n {2}\}/;
      if (!blk.test(src)) throw new Error('abort 分支块找不到（形态又变了）');
      return src.replace(blk, '');
    },
    expect: ['T16.7'] },

  { n: 'S4 onClick 的 export 不再按沙箱改道（沙箱里又去点 a[download]）',
    apply: function (src) {
      return rep(src,
        "if(a==='export')return inSandbox()?openJsonPanel('out'):exportJSON();",
        "if(a==='export')return exportJSON();");
    },
    expect: ['T16.18'] },

  { n: 'S5 customHTML 去掉沙箱提示行（用户不知道「为什么不能用」）',
    apply: function (src) {
      return rep(src, 'var sbxNote=inSandbox()', "var sbxNote=false&&inSandbox()");
    },
    expect: ['T16.21'] },

  { n: 'S6 inSandbox 恒返回 false（沙箱里不改道、不显示提示）',
    apply: function (src) {
      return rep(src,
        'try{return window.self!==window.top}catch(e){return true}',
        'return false;');
    },
    expect: ['T16.16'] },

  { n: 'S7 [反向] 把 connect/openfile 的 catch 改回裸拼英文原文（旧 Bug 复活）',
    apply: function (src) {
      return rep(src,
        ".catch(function(e){fsErrRoute('in',e)});",
        ".catch(function(e){toast('连接失败：'+((e&&e.message)||e))});");
    },
    expect: ['T16.8', 'T16.9'] },

  // 【重点】这条也**按预期存活**，是第二个已被证实的盲区：
  //   data.js T16.15 用 /Ctrl\+C/.test(整个函数体) 判「有 Ctrl+C 兜底」，而**注释也算**。
  //   工程师在 jsonCopyText 里加了一行注释「手机上没有 Ctrl+C…」，于是把兜底 toast 整句删掉，
  //   T16.15 依然通过 —— 静态断言此时被一句注释喂饱了。
  //   真正咬得住的是：_qa/sandbox_probe.js 的 ④b（动态，强制 execCommand 失败 + clipboard 不 settle）
  //   与 _qa/sandbox_static.js 的 2b（**去掉注释后**再断言 Ctrl+C 落地点）。
  { n: 'S8 jsonCopyText 去掉「请按 Ctrl+C」兜底文案（复制失败时点了没反应）',
    expectSurvive: true,
    apply: function (src) {
      const re = /toast\('已全选，请按 Ctrl\+C 复制[^']*'\);/;
      if (!re.test(src)) throw new Error('Ctrl+C 兜底文案找不到（文案又变了）');
      return src.replace(re, '');
    } },

  { n: 'S9 jsonLoadText 解析失败也先把数据清空（用户数据被毁）',
    apply: function (src) {
      return rep(src,
        "catch(err){toast('文本不是有效的数据 JSON');return}",
        "catch(err){data=emptyData();toast('文本不是有效的数据 JSON');return}");
    },
    expect: ['T16.14'] },

  { n: 'S10 renderModal 不再抓回已粘贴的草稿（refreshAll 一刷就丢输入）',
    apply: function (src) {
      return rep(src,
        "      var jd=jsonDraftValue('in');\n      if(jd!==null)m.draft=jd;\n",
        '');
    },
    expect: ['T16.13'] }
];

function runData(mutated) {
  const logs = [];
  const origLog = console.log, origExit = process.exit, origReadSync = fs.readFileSync;
  console.log = function () { logs.push(Array.prototype.slice.call(arguments).join(' ')) };
  let code = 0;
  process.exit = function (c) { code = (c == null ? 0 : c); const e = new Error('__exit__'); e.__exit = true; throw e };
  fs.readFileSync = function (p) {
    if (String(p) === APP) return mutated;
    return origReadSync.apply(fs, arguments);
  };
  try {
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  } catch (e) {
    if (!e || !e.__exit) code = 'THROW:' + (e && e.message);
  } finally {
    fs.readFileSync = origReadSync;
    console.log = origLog;
    process.exit = origExit;
  }
  const failLine = (logs.filter(function (l) { return l.indexOf('结果:') >= 0 }).pop()) || '(无汇总行)';
  const fails = logs.filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
  return { code: code, failLine: failLine, fails: fails };
}

let bad = 0;
console.log('===== 基线（未变异）应全绿 =====');
(function () {
  const r = runData(real);
  console.log('  ' + r.failLine + '  code=' + r.code);
  if (r.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 变异自证结果不可信') }
})();

for (const m of mutations) {
  console.log('\n===== ' + m.n + ' =====');
  let mutated;
  try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; continue }
  if (mutated === real) { console.log('  [!!] 变异未生效（源码未变化）'); bad++; continue }
  const r = runData(mutated);
  if (m.expectSurvive) {
    // 预期「静态断言抓不到」——抓到反而说明有人把 T16.3b 补强了，届时需要更新本文件的说明
    const survived = r.code === 0;
    console.log('  ' + r.failLine + '  code=' + r.code
      + (survived ? '  [盲区确认] 静态套件抓不到这条（等价变异体逃逸）' : '  [!!] 竟然抓到了 —— 说明 T16.3b 已被补强，请更新本文件'));
    if (!survived) bad++;
    continue;
  }
  const caught = m.expect.every(function (x) { return r.fails.some(function (l) { return l.indexOf(x) >= 0 }) });
  console.log('  ' + r.failLine + '  code=' + r.code + (r.code !== 0 && caught ? '  ✅ 目标断言已捕获' : '  [!!] 未捕获'));
  r.fails.slice(0, 3).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) });
  if (!(r.code !== 0 && caught)) bad++;
}

const active = mutations.filter(function (m) { return !m.expectSurvive }).length;
const survived = mutations.length - active;
console.log(bad
  ? ('\n===== 静态变异自证: ' + bad + ' 处未咬合 =====')
  : ('\n===== 静态变异自证: ' + active + '/' + active + ' 条目标变异均被捕获 ✅；'
    + '另有 ' + survived + ' 条按预期存活（S1 = T16.3b 口径盲区；S8 = T16.15 被注释喂饱口径盲区）'
    + '—— 两条都已由 sandbox_static.js 的 1.2 / 2b 与 mut30_dyn.js 的 D9 / D3 补上 ====='));
process.exit(bad ? 1 : 0);
