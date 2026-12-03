// ⚠️ 【自证统计口径】不要用 `grep ✅` 判断本套件是否通过：
//   每个变异体会自己打一行 ✅（目标断言已捕获），「锚点缺失 / 构造失败」时日志里照样有 ✅。
//   正确姿势：① 看**退出码**；② 或跑 `node _qa/mut_audit.js`（显式打 `❌ 锚点缺失`）。
// _qa/mut35.js —— 【v86·新体系】视图体系骨架的静态变异自证（跑 data.js，秒级）
//
// 为什么这是一个**新**套件，而不是修 mut32：
//   mut32 / mut32_dyn / qax_static / qax_dyn 四条全部围绕「五形态」（VMODES / ui.vmode /
//   modeHTML / modeBarHTML）。v85 已把「形态」整块删除 —— 那四条测的对象不存在了，
//   任何修补都只是让它们对空气断言。本套件替代它们，靶心换成 v85 立起来的新体系：
//     ① 视图只有**声明 type** 一条路径 → type/boardBy/timeField/cols 必须齐
//     ② vcfg 用 **view.key 单键**存储 → 有 ds 的视图 key 必须全局唯一
//     ③ 形态不得复活（反向守卫，防止两套视图体系并存）
//
// 每条变异都必须让 data.js 里**指定**的断言变红；改不红 = 断言没咬合，必须报出来。
// 用法：node _qa/mut35.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 80));
  return src.split(from).join(to);
}

const mutations = [
  // ===== 一、视图声明完整性（v85 之后唯一渲染依据）=====
  { n: 'N1 视图 key 去页前缀后撞车（lib_tbl → qa_tbl）→ vcfg 单键存储开始串味',
    apply: function (s) { return rep(s, "{key:'lib_tbl',label:'全部收藏'", "{key:'qa_tbl',label:'全部收藏'") },
    expect: ['[v86] vcfg 单键存储的前提：vcfgAllowed 视图的 key 全局唯一'] },

  { n: 'N2 看板丢 boardBy（成就看板按什么分列全靠猜）',
    apply: function (s) { return rep(s, "type:'board',ds:'achieve',boardBy:'rarity'", "type:'board',ds:'achieve'") },
    expect: ['[v86] 每个看板都声明 boardBy'] },

  // 【v93 退役】N3 时间线视图已全站删除，timeField 断言随视图移除

  { n: 'N4 表格丢 cols（回落 dsFields 全字段，id/createdAt 噪音全进表）',
    // 【v99】图书馆列已换 total/done（progress 拆成两个数字），锚点跟着换
    apply: function (s) { return rep(s, "cols:['status','kind','total','done','rating','author','year'],", '') },
    expect: ['[v86] 每个表格都显式声明 cols'] },

  { n: 'N5 画廊视图的 type 被改成 table（声明与渲染器错位，且丢 cols）',
    apply: function (s) { return rep(s, "{key:'ach_gal',label:'画廊',type:'gallery'", "{key:'ach_gal',label:'画廊',type:'table'") },
    expect: ['[v93] 11 个模块页的三视图签名齐全且 type 对应（_tbl/_brd/_gal）'] },

  // 【v93 退役】N6 成就页日历视图已删除，变异对象不存在

  // ===== 二、vcfg 键口径（v85 升 v2 + 单键取配置）=====
  { n: 'N7 VCFG_KEY 回落到 v1（旧视图名的配置静默命中同名新视图）',
    apply: function (s) { return rep(s, "var VCFG_KEY='wb_xiren_vcfg_v2';", "var VCFG_KEY='wb_xiren_vcfg_v1';") },
    expect: ['[v85] 独立存储键已升 v2（旧键名不再命中新视图）'] },

  { n: 'N8 vcfgOf 改成全局单槽（给图书馆配的列，AI问答页也照着渲染）',
    apply: function (s) { return rep(s, 'var raw=ui.vcfg[view.key]||{};', 'var raw=ui.vcfg.global||{};') },
    expect: ['vcfgOf 按 view.key 单键取配置'] },

  { n: 'N9 列候选不再剔除「名称来源字段」（名称与标题两列并存，同义重复）',
    apply: function (s) { return rep(s, 'var tk=titleKeyOf(ds);', "var tk='';") },
    expect: ['[v86] 列候选用 titleKeyOf 剔除名称列'] },

  // ===== 三、形态不得复活（v85 的整块退场）=====
  { n: 'N10 复活 modeHTML（形态旁路回归，与声明 type 形成两套体系）',
    apply: function (s) { return rep(s, 'function viewBodyHTML(p,v){', "function modeHTML(view,mode){return tblHTML(view)}\nfunction viewBodyHTML(p,v){") },
    expect: ['[v85] 形态符号已删除：modeHTML'] },

  { n: 'N11 vmMode 槽重新长回 ui 字面量（后续代码会开始往里写）',
    apply: function (s) { return rep(s, "vfilter:{},pdate:{}", "vfilter:{},vmode:{},pdate:{}") },
    expect: ['[v85] ui 字面量里没有 vmode 槽'] },

  { n: 'N12 工具栏重新渲染形态下拉（data-vmode 回到 DOM）',
    apply: function (s) {
      return rep(s, 'h+=\'<div class="right">\'',
        'h+=\'<select data-vmode="x"></select><div class="right">\'')
    },
    expect: ['[v85] 工具栏不再渲染形态下拉'] },

  { n: 'N13 复活 groupHTML（列表形态那层壳，v85 已随形态删除）',
    apply: function (s) { return rep(s, 'function viewBodyHTML(p,v){', "function groupHTML(view){return ''}\nfunction viewBodyHTML(p,v){") },
    expect: ['[v85] groupHTML 已删除'] },

  // ===== 四、v85 修过的洞：竖线门槛（本轮补回的断言，防再次退化）=====
  { n: 'N14 竖线去掉 vcfgAllowed 门槛（无配置条的视图也长出孤立分隔线）',
    apply: function (s) { return rep(s, "((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')", "(fb?'<span class=\"vcfg-sep\"></span>':'')") },
    expect: ['竖线条件 = fb && vcfgAllowed(v)'] }
];

function runM(mutated) {
  const logs = [];
  const origLog = console.log, origExit = process.exit, origRead = fs.readFileSync;
  console.log = function () { logs.push(Array.prototype.slice.call(arguments).join(' ')) };
  let code = 0;
  process.exit = function (c) { code = (c == null ? 0 : c); const e = new Error('__exit__'); e.__exit = true; throw e };
  fs.readFileSync = function (p) { if (String(p) === APP) return mutated; return origRead.apply(fs, arguments) };
  try {
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  } catch (e) {
    if (!e || !e.__exit) code = 'THROW:' + (e && e.message);
  } finally {
    fs.readFileSync = origRead; console.log = origLog; process.exit = origExit;
  }
  return { code: code, fails: logs.filter(function (l) { return l.indexOf('[FAIL]') >= 0 }) };
}

let bad = 0;
console.log('===== 基线（未变异）应全绿 =====');
(function () {
  const r = runM(real);
  console.log('  code=' + r.code + '  FAIL 行=' + r.fails.length);
  if (r.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 自证结果不可信') }
})();

for (const m of mutations) {
  console.log('\n===== ' + m.n + ' =====');
  let mutated;
  try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; continue }
  if (mutated === real) { console.log('  [!!] 变异未生效（源码未变化）'); bad++; continue }
  const r = runM(mutated);
  const caught = m.expect.every(function (x) { return r.fails.some(function (l) { return l.indexOf(x) >= 0 }) });
  console.log('  ' + (r.code !== 0 && caught ? '[OK] ' : '[!!] ') + 'code=' + r.code + '  捕获 ' + r.fails.length + ' 条');
  m.expect.forEach(function (x) {
    const hit = r.fails.filter(function (l) { return l.indexOf(x) >= 0 })[0];
    console.log('  ↳ ' + (hit ? hit.trim().slice(0, 150) : '（未命中：' + x + '）'));
  });
  if (!(r.code !== 0 && caught)) bad++;
}

console.log(bad
  ? ('\n===== 新体系变异自证: ' + bad + ' 处未咬合 =====')
  : ('\n===== 新体系变异自证: ' + mutations.length + '/' + mutations.length + ' 条均被捕获 ✅ ====='));
process.exit(bad ? 1 : 0);
