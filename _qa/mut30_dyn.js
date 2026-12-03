// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut30_dyn.js —— 【2026-10-31·内嵌预览兜底】动态变异自证
// 每条变异 = 把源码改坏一处 → 交给**真实浏览器**跑（sandbox.js 沙箱 iframe / sandbox_top.js 顶层窗口）
// → 看目标断言是否真的变红。改不红 = 断言是假的，必须报出来。
// 用法：node _qa/mut30_dyn.js
//
// 与 mut30.js（静态、跑 data.js）的分工：
//   静态那套只能看源码字符串，验不出「行为」；这套只跑真浏览器，验得出「用户会遇到什么」。
//   两边各有盲区，本文件里特意放了 D9 来量化静态套件的盲区。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 60));
  return src.split(from).join(to);
}

const IN_SANDBOX_BODY = 'try{return window.self!==window.top}catch(e){return true}';
// 复制三级兜底的整块（文案会改，所以只用「锚点前缀 + 逐行」精确匹配当前源）。
// 用宽松一点的做法：直接从源码里抓 jsonCopyText 的函数体，避免文案一改就构造失败。
function copyBodyOf(src) {
  const m = src.match(/function jsonCopyText\(\)\{[\s\S]*?\n\}/);
  if (!m) throw new Error('抓不到 jsonCopyText 函数体');
  return m[0];
}

const mutations = [
  // ---------------- 沙箱 iframe 里跑（sandbox.js）----------------
  { runner: 'sandbox.js',
    n: 'D1 inSandbox() 恒返回 false（沙箱里不改道、不显示提示、退回点被禁的选择器）',
    apply: function (src) { return rep(src, IN_SANDBOX_BODY, 'return false;') },
    expect: ['② 数据卡渲染了沙箱说明', '③ 导出改道', '⑤ 沙箱里没有退回去点 #fileInput'] },

  { runner: 'sandbox.js',
    n: 'D2 jsonPanelBodyHTML 的 out 分支去掉 esc()（数据里的标签破坏结构 / 注入）',
    apply: function (src) {
      return rep(src,
        "+' style=\"'+JSONIO_TA_STYLE+'\">'+esc(exportDocText())+'</textarea>';",
        "+' style=\"'+JSONIO_TA_STYLE+'\">'+exportDocText()+'</textarea>';");
    },
    expect: ['③b 模态里没有被数据注入的元素', '③b 导出文本仍可 JSON.parse'] },

  { runner: 'sandbox.js',
    n: 'D3 jsonCopyText 改成「只异步 clipboard」（不再同步落地 Ctrl+C 指令）',
    apply: function (src) {
      // 把整个函数体换成「只异步写剪贴板」：这就是本次 Bug 里踩过的那个坑的复现形态。
      return rep(src, copyBodyOf(src),
        'function jsonCopyText(){var ta=$(\'#jsonIOText\');if(!ta){toast(\'请先打开「导出数据（文本）」面板\');return}'
        + 'var txt=String(ta.value||\'\');'
        + 'try{ta.focus();ta.select()}catch(err0){}'
        + 'if(navigator.clipboard&&navigator.clipboard.writeText){'
        + 'try{navigator.clipboard.writeText(txt).then(function(){toast(\'已复制到剪贴板\')}).catch(function(){})}catch(err2){}}'
        + '\n}');
    },
    expect: ['④b 同步就给出', '④ 复制后必定立刻给出下一步提示'] },

  { runner: 'sandbox.js',
    n: 'D4 fsErrRoute 删掉 abort 早退（用户点取消 → 落到兜底分支 → 弹错一句「已取消」）',
    apply: function (src) {
      const blk = /if\(info\.kind==='abort'\)\{[\s\S]{0,300}?return;\n {2}\}/;
      if (!blk.test(src)) throw new Error('abort 分支块找不到（形态又变了）');
      return src.replace(blk, '');
    },
    expect: ['⑪ 取消后 toast 文案未变'] },

  { runner: 'sandbox.js',
    n: 'D5 jsonLoadText 解析失败时先把数据清空（用户数据被毁）',
    apply: function (src) {
      return rep(src, "catch(err){toast('文本不是有效的数据 JSON');return}",
        "catch(err){data=emptyData();toast('文本不是有效的数据 JSON');return}");
    },
    expect: ['⑥ 数据未被清空'] },

  { runner: 'sandbox.js',
    n: 'D6 renderModal 不再抓回已粘贴的草稿（refreshAll 一刷就丢输入）',
    apply: function (src) {
      return rep(src, "      var jd=jsonDraftValue('in');\n      if(jd!==null)m.draft=jd;\n", '');
    },
    expect: ['⑫ refreshAll 后草稿仍在'] },

  { runner: 'sandbox.js',
    n: 'D10 摘掉 looksLikeDataDoc 形状守卫（能解析的外来 JSON 会把 data 静默清空并落盘）',
    apply: function (src) {
      const line = "  if(!looksLikeDataDoc(obj)){toast('这段文本不像本应用的数据，已停止导入（现有数据未改动）');return}\n";
      if (src.indexOf(line) < 0) throw new Error('looksLikeDataDoc 守卫那一行找不到（形态又变了）');
      return rep(src, line, '');
    },
    expect: ['⑥b 十一种「能解析但不像本应用数据」的文本全部被拒且不动数据'] },

  // 【team-lead 点名】守卫「恒定 true」= 装了个永远放行的守卫，比没有更糟（看起来有保护）
  { runner: 'sandbox.js',
    n: 'D11 looksLikeDataDoc 恒返回 true（守卫装样子，外来 JSON 照样清空数据）',
    apply: function (src) {
      const m = src.match(/function looksLikeDataDoc\(o\)\{[\s\S]*?\n\}/);
      if (!m) throw new Error('looksLikeDataDoc 函数体找不到');
      return rep(src, m[0], 'function looksLikeDataDoc(o){\n  return true;\n}');
    },
    expect: ['⑥b 十一种「能解析但不像本应用数据」的文本全部被拒且不动数据'] },

  // 【team-lead 点名】toast 文案改一个词 —— 三处必须逐字相同。
  // 注意：不能用 sandbox.js 的 ⑧ 来咬，因为 ⑧ 走的是 fsErrRoute（HAS_FS=true）那条路，
  //       改 connectNewFile 里的 toast 根本碰不到它。这条契约由 sandbox_static.js 的 4a.2 持有。
  { runner: 'sandbox_static.js',
    n: 'D12 沙箱提示改一个词（内嵌预览 → 嵌入预览）：pickDataFile 不再与 fsErrRoute 逐字相同',
    apply: function (src) {
      const line = "      toast('当前页面在内嵌预览里，浏览器禁止弹出文件选择器；已为你打开「数据中转」面板');";
      if (src.indexOf(line) < 0) throw new Error('pickDataFile 的 toast 找不到');
      return rep(src, line, line.replace('内嵌预览', '嵌入预览'));
    },
    expect: ['4a.2 pickDataFile 的提示与 fsErrRoute 逐字相同'] },

  // 【team-lead 点名】connect 沙箱分支去掉 toast —— 只在 !HAS_FS 才走到，所以要配合 HAS_FS=false
  { runner: 'sandbox.js',
    n: 'D13 !HAS_FS + 沙箱：pickDataFile 分支去掉 toast（又变回「静默弹面板」）',
    apply: function (src) {
      const s1 = rep(src, NO_FS, 'var HAS_FS=false;');
      const blk = "    if(inSandbox()){\n      toast('当前页面在内嵌预览里，浏览器禁止弹出文件选择器；已为你打开「数据中转」面板');\n      openJsonPanel('in');\n      return;\n    }";
      if (s1.indexOf(blk) < 0) throw new Error('connect 的 !HAS_FS 沙箱块找不到');
      const shrunk = "    if(inSandbox()){\n      openJsonPanel('in');\n      return;\n    }";
      // 【v87】入口已合并，这个块现在全站只剩一处（pickDataFile）
      const i = s1.indexOf(blk);
      return s1.slice(0, i) + shrunk + s1.slice(i + blk.length);
    },
    expect: ['⑧ 提示逐字等于'] },

  // 【team-lead 点名】backupAs 改回路过面板、直接 exportJSON —— 已在 K1 覆盖，这里保留指向说明

  // 【反向·别一刀切过头】守卫改「恒 false」= 把合法数据也拦掉（用户连自己的备份都恢复不了）
  { runner: 'sandbox_static.js',
    n: 'D14 looksLikeDataDoc 恒返回 false（一刀切：连真实/空数据导出都拒绝，用户恢复不了备份）',
    apply: function (src) {
      const m = src.match(/function looksLikeDataDoc\(o\)\{[\s\S]*?\n\}/);
      if (!m) throw new Error('looksLikeDataDoc 函数体找不到');
      return rep(src, m[0], 'function looksLikeDataDoc(o){\n  return false;\n}');
    },
    expect: ['4.5f 空数据导出（组内全空）必须被接受'] },

  // ---------------- 顶层窗口里跑（sandbox_top.js）----------------
  { runner: 'sandbox_top.js',
    n: 'D7 onClick 的 export 恒走文本面板（顶层窗口被塞进面板，多绕一步）',
    apply: function (src) {
      return rep(src, "if(a==='export')return inSandbox()?openJsonPanel('out'):exportJSON();",
        "if(a==='export')return openJsonPanel('out');");
    },
    expect: ['③ 确实走了一条 <a download>', '③ 没有开文本面板'] },

  { runner: 'sandbox_top.js',
    n: 'D8 inSandbox() 恒返回 true（「判不出时按是处理」的兜底误伤顶层窗口）',
    apply: function (src) { return rep(src, IN_SANDBOX_BODY, 'return true;') },
    expect: ['① inSandbox() 返回 false', '② 没有沙箱提示文案', '④ 点击确实交给了 #fileInput'] },

  { runner: 'sandbox_top.js',
    n: 'D9 fsErrInfo 去掉 /cross.?origin/i（顶层窗口会退回 other，不再给兜底面板）',
    apply: function (src) {
      return rep(src, "if(/sandbox/i.test(message)||/cross.?origin/i.test(message)){",
        "if(/sandbox/i.test(message)){");
    },
    expect: ['⑥-b 实测变体（含 Cross origin）→ sandbox'] },

  // ---------------- 等价性探针（预期「不该变红」的证据）----------------
  { runner: 'sandbox.js', expectGreen: true,
    n: 'E1 fsErrInfo 去掉 /cross.?origin/i —— 沙箱 iframe 里**应当照样全绿**（证明该条对真实 Bug 路径是冗余的）',
    apply: function (src) {
      return rep(src, "if(/sandbox/i.test(message)||/cross.?origin/i.test(message)){",
        "if(/sandbox/i.test(message)){");
    } }
];

// ---------------- backupAs 补漏：双向守卫 ----------------
// 背景：QA 在 2026-10-31 发现「沙箱预览 + 没有 File System Access 的浏览器」下点「另存为备份」
//   会走 <a download> 并 toast「已导出 JSON 文件」——谎报成功。工程师已修：
//   `if(!HAS_FS){return inSandbox()?openJsonPanel('out'):exportJSON()}`。
//   这里双向钉住：① 修好的版本必须真的不再谎报；② 把那行改回去必须立刻变红。
//   HAS_FS 是启动时算好的常量，探针改不了，只能在副本源码里置 false 来模拟那类浏览器。
const NO_FS = 'var HAS_FS=!!(window.showSaveFilePicker&&window.showOpenFilePicker);';
const GUARD = "if(!HAS_FS){return inSandbox()?openJsonPanel('out'):exportJSON()}";

const fixGuards = [
  { runner: 'sandbox.js', expectAbsent: ['⑨', '⑧ 选择数据文件失败后自动开'],
    n: 'F1 [修复验证] 模拟「沙箱 + 无 FS API」：唯一入口不再把人堵死，'
      + '选择数据文件开 in 面板、导出开 out 面板（这两条「自动开面板」断言必须全绿）',
    apply: function (src) { return rep(src, NO_FS, 'var HAS_FS=false;') } },

  { runner: 'sandbox.js',
    n: 'K1 [回归守卫] 沙箱里导出不再分流（直接 exportJSON）→ ⑨ 必须立刻变红',
    apply: function (src) {
      const s1 = rep(src, NO_FS, 'var HAS_FS=false;');
      // 【v87】backupAs 已并入 exportJSON，原来的 GUARD 串不存在了。
      //   合并后真正的「谎报」回归点是：点击链路上的沙箱分流被去掉 —— 沙箱里 <a download> 会被拦，
      //   exportJSON 却照样 toast「已导出 JSON 文件」。去掉分流正好复现这个缺陷。
      return rep(s1, "if(a==='export')return inSandbox()?openJsonPanel('out'):exportJSON();",
        "if(a==='export')return exportJSON();");
    },
    expect: ['⑨ 导出改道「数据中转」面板', '⑨ 导出没有偷偷走 <a download>'] }
];

function runOne(runner, file) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(__dirname, runner)],
      { env: Object.assign({}, process.env, { QA_APP: file }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', function (d) { out += d });
    const t = setTimeout(function () { try { p.kill() } catch (e) { } }, 8 * 60 * 1000);
    p.on('close', function (code) { clearTimeout(t); resolve({ code: code, out: out }) });
  });
}

function summarize(out) {
  const m = out.match(/结果:\s*(\d+) 通过 \/ (\d+) 失败/);
  return m ? ('通过 ' + m[1] + ' / 失败 ' + m[2]) : '(无汇总行)';
}

(async function () {
  let bad = 0;
  const tmpdirs = [];
  function mkapp(mutated) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbqamut30_'));
    tmpdirs.push(dir);
    const f = path.join(dir, 'app.html');
    fs.writeFileSync(f, mutated, 'utf8');
    return f;
  }

  console.log('===== 基线（未变异）两个 runner 都应全绿 =====');
  for (const r of ['sandbox.js', 'sandbox_top.js']) {
    const x = await runOne(r, APP);
    console.log('  ' + r + '  exit=' + x.code + '  ' + summarize(x.out));
    if (x.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 变异自证结果不可信') }
  }

  for (const m of mutations) {
    let mutated;
    try { mutated = m.apply(real) } catch (e) { console.log('\n[!!] ' + m.n + ' 构造失败: ' + e.message); bad++; continue }
    if (mutated === real) { console.log('\n[!!] ' + m.n + ' 变异未生效'); bad++; continue }
    const r = await runOne(m.runner, mkapp(mutated));
    const failLines = r.out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
    if (m.expectGreen) {
      const ok = r.code === 0 && failLines.length === 0;
      console.log('\n' + (ok ? '[等价] ' : '[!!] ') + m.n);
      console.log('  ' + m.runner + '  exit=' + r.code + '  ' + summarize(r.out));
      if (!ok) { bad++; failLines.slice(0, 4).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) }) }
      continue;
    }
    const caught = m.expect.every(function (x) { return failLines.some(function (l) { return l.indexOf(x) >= 0 }) });
    console.log('\n' + (r.code !== 0 && caught ? '[OK] ' : '[!!] ') + m.n);
    console.log('  ' + m.runner + '  exit=' + r.code + '  ' + summarize(r.out) + '  捕获 ' + failLines.length + ' 条');
    failLines.slice(0, 3).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) });
    if (!(r.code !== 0 && caught)) bad++;
  }

  // ---- backupAs 补漏的双向守卫 ----
  console.log('\n===== backupAs 补漏：修复验证 + 回归守卫 =====');
  for (const m of fixGuards) {
    let mutated;
    try { mutated = m.apply(real) } catch (e) { console.log('[!!] ' + m.n + ' 构造失败: ' + e.message); bad++; continue }
    const r = await runOne(m.runner, mkapp(mutated));
    const failLines = r.out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
    if (m.expectAbsent) {
      // 该组断言里「不许出现」的失败（注意：模拟无 FS API 时 ⑧⑩⑭ 本来就会失败，那些不归这里管）
      const dirty = failLines.filter(function (l) {
        return m.expectAbsent.some(function (x) { return l.indexOf(x) >= 0 });
      });
      const ok = dirty.length === 0;
      console.log((ok ? '[OK] ' : '[!!] ') + m.n);
      console.log('  ' + m.runner + '  exit=' + r.code + '  ' + summarize(r.out));
      dirty.slice(0, 3).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) });
      if (!ok) bad++;
      continue;
    }
    const caught = m.expect.every(function (x) { return failLines.some(function (l) { return l.indexOf(x) >= 0 }) });
    console.log((caught ? '[OK] ' : '[!!] ') + m.n);
    console.log('  ' + m.runner + '  exit=' + r.code + '  ' + summarize(r.out));
    m.expect.forEach(function (x) {
      const hit = failLines.filter(function (l) { return l.indexOf(x) >= 0 })[0];
      console.log('  ↳ ' + (hit ? hit.trim().slice(0, 150) : '（未命中：' + x + '）'));
    });
    if (!caught) bad++;
  }

  for (const d of tmpdirs) { try { fs.rmSync(d, { recursive: true, force: true }) } catch (e) { } }
  const active = mutations.filter(function (m) { return !m.expectGreen }).length;
  console.log(bad
    ? ('\n===== 动态变异自证: ' + bad + ' 处未咬合 =====')
    : ('\n===== 动态变异自证: ' + active + '/' + active + ' 条目标变异均被捕获 ✅；'
      + fixGuards.length + ' 条 backupAs 双向守卫通过；1 条等价性探针按预期未变红 ====='));
  process.exit(bad ? 1 : 0);
})();
