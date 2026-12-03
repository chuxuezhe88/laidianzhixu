// ⚠️ 【自证统计口径】不要用 `grep ✅` 判断本套件是否通过：锚点缺失 / 构造失败时日志里也有 ✅。
//   只认退出码，或跑 `node _qa/mut_audit.js`。
// _qa/mut35_dyn.js —— 【v86·新体系】行为层动态变异自证（真无头 Edge，跑 v86_probe.js）
//
// 覆盖 mut32_dyn / qax_dyn 留下的空位，但靶心换成 v85 之后的新体系：
//   ① 91 视图全部可渲染（无空白 / 无脏词 / 不抛错）
//   ② 五种声明类型各自出**对应的 DOM**（table/nt-col/nt-card/nt-cal/nt-li）
//   ③ vcfg 按 view.key 隔离（给 A 页配列，B 页不得跟着变）
//   ④ vfilterKey 含页名（同名 key 不串味）
//   ⑤ DOM 里不得有 data-vmode 残留
//
// 用法：node _qa/mut35_dyn.js        跑全部
//       node _qa/mut35_dyn.js base   只跑基线（排查探针本身时用）
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const PROBE = path.join(__dirname, 'v86_probe.js');
const EDGE=require('./lib/edge');

const api = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,',
  '    vcfgOf:vcfgOf,setVcfg:setVcfg,vfilterKey:vfilterKey,colsOf:colsOf,',
  '    setPage:function(pid){ui.page=pid;}};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

function buildApp(src) {
  let s = src;
  s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');
  const probe = fs.readFileSync(PROBE, 'utf8');
  s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });
  return s;
}

const WRITER = [
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__probe&&window.__api&&window.__api.data){',
  '      setTimeout(function(){',
  '        var out={};',
  '        try{ out.r=window.__probe.v86(); }catch(e){ out.err=e.message; }',
  '        var pre=document.createElement("pre");',
  '        pre.id="__qa_out";',
  '        pre.textContent=JSON.stringify(out);',
  '        document.body.appendChild(pre);',
  '      },400);',
  '      return;',
  '    }',
  '    if(t++>300)return;',
  '    setTimeout(poll,10);',
  '  })();',
  '})();'
].join('\n');

function runHeadless(tag, src) {
  return new Promise(function (resolve) {
    const tmp = path.join(os.tmpdir(), 'wbqa35_' + tag + '_' + Date.now());
    fs.mkdirSync(tmp, { recursive: true });
    const file = path.join(tmp, 'app.html');
    let s = buildApp(src);
    s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });
    fs.writeFileSync(file, s, 'utf8');
    const args = [
      '--headless=new', '--disable-gpu', '--no-sandbox',
      '--user-data-dir=' + path.join(tmp, 'prof'),
      '--window-size=1440,900',
      '--virtual-time-budget=6000',
      '--dump-dom',
      'file:///' + file.replace(/\\/g, '/')
    ];
    const p = spawn(EDGE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let dom = '';
    p.stdout.on('data', function (d) { dom += d.toString() });
    p.stderr.on('data', function () { });
    const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 150000);
    p.on('error', function (e) { clearTimeout(kill); resolve({ err: 'RUN_ERROR:' + e.message }) });
    p.on('close', function (code) {
      clearTimeout(kill);
      const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
      if (!m) return resolve({ err: 'NO_OUTPUT exit=' + code, dom: dom.length });
      const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
      try { resolve(JSON.parse(txt)) } catch (e) { resolve({ err: 'PARSE:' + e.message, raw: txt.slice(0, 300) }) }
    });
  });
}

// —— 基线口径：全部必须成立，否则后面的变异自证没有意义 ——
function baseFails(r) {
  if (!r || r.err) return ['基线无输出: ' + (r && r.err)];
  const x = r.r || {};
  const f = [];
  if (x.total !== 63) f.push('视图总数 ' + x.total + ' ≠ 61');
  if (x.vmodeEls !== 0) f.push('DOM 里有 data-vmode 残留 ' + x.vmodeEls + ' 个');
  if ((x.blank || []).length) f.push('空白视图 ' + (x.blank || []).join(','));
  if ((x.dirty || []).length) f.push('脏词视图 ' + (x.dirty || []).join(','));
  if ((x.threw || []).length) f.push('渲染抛错 ' + (x.threw || []).join(' | '));
  if (x.cfgIso !== true) f.push('vcfg 未隔离 lib=' + JSON.stringify(x.cfgLib) + ' qa=' + JSON.stringify(x.cfgQa));
  if (x.filterIso !== true) f.push('vfilterKey 未隔离 ' + x.kA + ' vs ' + x.kB);
  if ((x.sigBad || []).length) f.push('五视图 DOM 不匹配 ' + (x.sigBad || []).join(','));
  return f;
}

const mutations = [
  {
    n: 'D1 vcfgOf 改成全局单槽（给图书馆配的列，AI问答页照着渲染）',
    apply: function (s) {
      const a = 'var raw=ui.vcfg[view.key]||{};';
      if (s.indexOf(a) < 0) throw new Error('源串找不到');
      return s.split(a).join('var raw=ui.vcfg.global||{};');
    },
    why: 'cfgIso 必须变 false（两页读到同一份配置）',
    check: function (x) { return x.cfgIso === false }
  },
  {
    n: 'D2 vfilterKey 去掉页前缀（同名 key 跨页串味）',
    apply: function (s) {
      const a = "  return String(ui.page==null?'':ui.page)+'/'+String(view.key);";
      if (s.indexOf(a) < 0) throw new Error('源串找不到');
      return s.split(a).join("  return String(view.key);");
    },
    why: 'filterIso 必须变 false（不同页产出同一个键）',
    check: function (x) { return x.filterIso === false }
  },
  {
    n: 'D3 工具栏塞回 data-vmode 控件（形态残留回到 DOM）',
    apply: function (s) {
      const a = 'h+=\'<div class="right">\'';
      if (s.indexOf(a) < 0) throw new Error('源串找不到');
      return s.split(a).join('h+=\'<select data-vmode="x"></select><div class="right">\'');
    },
    why: 'vmodeEls 必须 > 0',
    check: function (x) { return x.vmodeEls > 0 }
  },
  {
    n: 'D4 画廊分支退回 tblHTML（声明 type=gallery 却渲染成表格）',
    apply: function (s) {
      const a = "if(v.type==='gallery')return galleryHTML(v);";
      if (s.indexOf(a) < 0) throw new Error('源串找不到');
      return s.split(a).join("if(v.type==='gallery')return tblHTML(v);");
    },
    why: '11 个 _gal 视图的 sigBad 必须报缺 .nt-card',
    check: function (x) { return (x.sigBad || []).filter(function (t) { return /_gal/.test(t) }).length >= 10 }
  },
 // 【v93 退役】D5 时间线分支、D6 日历分支：视图与分发都已删除，变异对象不存在
];

const real = fs.readFileSync(APP, 'utf8');
let bad = 0;

(async function () {
  console.log('===== 基线（未变异）应全绿 =====');
  const base = await runHeadless('base', real);
  if (base.err) {
    console.log('  [!!] ' + base.err + (base.raw ? '  ' + base.raw : ''));
    if (base.dom) console.log('  dom 长度=' + base.dom);
    process.exit(1);
  }
  const bf = baseFails(base);
  const B = base.r || {};
  console.log('  视图 ' + B.total + ' / 空白 ' + (B.blank || []).length + ' / 脏词 ' + (B.dirty || []).length
    + ' / 抛错 ' + (B.threw || []).length + ' / vmode 残留 ' + B.vmodeEls
    + ' / cfgIso ' + B.cfgIso + ' / filterIso ' + B.filterIso
    + ' / sigBad ' + (B.sigBad || []).length);
  if (bf.length) {
    bad++;
    bf.forEach(function (t) { console.log('  [!!] ' + t) });
    console.log('  [!!] 基线不为 0 → 自证结果不可信');
  }
  if (process.argv[2] === 'base') { process.exit(bf.length ? 1 : 0) }

  for (const m of mutations) {
    console.log('\n===== ' + m.n + ' =====');
    let mutated;
    try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; continue }
    if (mutated === real) { console.log('  [!!] 变异未生效（源码未变化）'); bad++; continue }
    const r = await runHeadless('m' + mutations.indexOf(m), mutated);
    if (r.err) { console.log('  [!!] ' + r.err); bad++; continue }
    const x = r.r || {};
    const f = baseFails(r).filter(function (t) { return t.indexOf('基线') < 0 });
    const hit = m.check(x);
    console.log('  ' + (hit ? '[OK] ' : '[!!] ') + m.why + '  （触发 ' + f.length + ' 条）');
    f.slice(0, 3).forEach(function (t) { console.log('  ↳ ' + t.slice(0, 150)) });
    if (!hit) { console.log('  ↳ 未咬合：' + m.why) ; bad++ }
  }

  console.log(bad
    ? ('\n===== 动态变异自证: ' + bad + ' 处未咬合 =====')
    : ('\n===== 动态变异自证: ' + mutations.length + '/' + mutations.length + ' 均被捕获 ✅ ====='));
  process.exit(bad ? 1 : 0);
})();
