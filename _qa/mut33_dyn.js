// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut33_dyn.js —— 【v73·记账】动态变异自证（跑 v73.js，真浏览器）
// 每条变异 = 把源码改坏一处 → 交给真实无头 Edge 跑 v73.js → 看目标断言是否真的变红。
//   改不红 = 断言是假的 / 等价变异体，必须报出来。
// 与 mut33.js（静态、跑 data.js）的分工：静态那套只看源码字符串，验不出「行为」；这套只跑真浏览器。
// 用法：node _qa/mut33_dyn.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 70));
  return src.split(from).join(to);
}

const SAMPLE_LOOP = '  STRUCT.lists.forEach(function(k){s[k].forEach(function(x){x.sample=true})});\n' +
  '  Object.keys(STRUCT.groups).forEach(function(g){\n' +
  '    STRUCT.groups[g].forEach(function(k){s[g][k].forEach(function(x){x.sample=true})});\n' +
  '  });\n';

const mutations = [
  // ⚠️ 变异设计教训：只把最后一行换成 Math.round(Number(s)*100) 是**等价变异体**（实测存活）——
  //   因为正则已经把输入限成 1~9 位整数 + 0~2 位小数，而两位小数 ×100 的浮点误差远小于 0.5，
  //   Math.round 一定能得到正确整数。ARCH 文档里"17.68*100===1767.99… 会得到 1767"这句是**错的**
  //   （那是没取整的结果）。所以这条变异改成真正有风险的那种：整段换成朴素的 Number()*100。
  { n: 'D1 parseCents 换成朴素的 Number()*100（丢掉小数位与科学计数法校验：1.005→101、1e3→100000）',
    apply: function (src) {
      return rep(src, "  if(!/^-?\\d{1,9}(\\.\\d{0,2})?$/.test(s))return null;\n", '');
    },
    expect: ['parseCents 15 例全部命中'] },

  { n: 'D2 种子期初写成元（opening 1000.00 → 1000 分 = 10 元，整库金额静默缩小 100 倍）',
    apply: function (src) { return rep(src, 'opening:100000,note:', 'opening:1000,note:') },
    expect: ['种子金额全是整数分'] },

  { n: 'D3 billing 种子段挪到 sample 标记循环之前（清空示例会把内建分类/账本一起删掉 → 模块不可用）',
    apply: function (src) {
      if (src.indexOf(SAMPLE_LOOP) < 0) throw new Error('sample 循环找不到');
      const s1 = src.replace(SAMPLE_LOOP, '');
      return rep(s1, '  return s;\n}', SAMPLE_LOOP + '  return s;\n}');
    },
    expect: ['账本/账户/分类**不带** sample 标记'] },

  { n: 'D4 acctBalance 只统计第一个账本（切换账本时同一张卡余额会变 = 明确的认知错误）',
    apply: function (src) {
      return rep(src, '  data.billing.entries.forEach(function(e){\n    if(!e||isGone(e))return;\n    var a=Number(e.amount);',
        '  var only=(data.billing.ledgers[0]||{}).id;\n  data.billing.entries.forEach(function(e){\n    if(!e||isGone(e))return;\n    if(e.ledgerId!==only)return;\n    var a=Number(e.amount);');
    },
    expect: ['跨账本一致'] },

  { n: 'D5 monthTotals 把转账也算进支出（转账污染收支合计）',
    apply: function (src) { return rep(src, "    if(r.dir==='in')t.in+=a;\n    else if(r.dir==='out')t.out+=a;", "    if(r.dir==='in')t.in+=a;\n    else t.out+=a;") },
    expect: ['monthTotals 支出 = 1300（转账 9999 不计入）'] },

  { n: 'D6 dayTotals 把转账也算进支出（日小计被转账污染）',
    apply: function (src) { return rep(src, "    if(r.dir==='in')map[d].in+=a;\n    else if(r.dir==='out')map[d].out+=a;", "    if(r.dir==='in')map[d].in+=a;\n    else map[d].out+=a;") },
    expect: ['没有任何一天的 out 被转账污染'] },

  { n: 'D7 viewBodyHTML 的 4 条新分支被删（4 个视图静默回落成表格）',
    apply: function (src) {
      return rep(src, "  if(v.type==='billflow')return billflowHTML(v);\n  if(v.type==='accountBal')return accountBalHTML(v);\n  if(v.type==='billstat')return billstatHTML(v);\n  if(v.type==='books')return booksHTML(v);\n", '');
    },
    expect: ['viewBodyHTML 的 4 条新分支**全部**在末条 return tblHTML(v) 之前'] },

  { n: 'D8 delRec 回到无条件 confirm（宽屏删一笔账也要弹确认 = 高频操作被拖慢）',
    apply: function (src) { return rep(src, "  if(ds!=='entry'||mobileViewOn()){if(!confirm(", '  if(true){if(!confirm(') },
    expect: ['宽屏删除 entry **不弹**确认'] },

  { n: 'D9 billSubmit 不再拦空/0 金额（存出一条 0 元的假账）',
    apply: function (src) { return rep(src, "  if(c===''||c<=0){toast('金额要大于 0');return false}", "  if(c==='')c=0;") },
    expect: ['金额为空时保存被拒'] },

  { n: 'D10 vfilterDimsOf 去掉 ds !== entry 的排除（一笔 2020 年的支出会被判「逾期」）',
    apply: function (src) { return rep(src, "if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due'", "if(DATE_F[ds])out.push({key:'due'") },
    expect: ['流水筛选维度 = dir,accountId,categoryId'] },

  { n: 'D11 billFieldVal 非法输入时清空控件（等于替用户删掉原金额）',
    apply: function (src) { return rep(src, "      el.value=fmtCents(el.getAttribute('data-last')||'');", "      el.value='';") },
    expect: ['金额非法输入 → 控件还原到 data-last 原值'] },

  // 【v73·复核】原 D12「只去掉 onChange 的主防线」被判定为**运行时等价变异体**：
  //   billFieldVal 里还有一份兜底，行为仍然正确（这正是防御纵深该有的样子）→ 本套件（只看行为）
  //   咬不住它，属于设计上无法动态杀死的变异。主防线的存在与位置改由静态 mut33 的 M32 咬住。
  //   真正会破坏行为的形态是「两层都去掉」，见下面 D20。

  { n: 'D13 cellHTML 的 money 分支改用 (v/100) 显示（表格与编辑器显示不一致）',
    apply: function (src) { return rep(src, "  if(f.type==='money')return (v===''||v==null)?'<span class=\"muted\">—</span>':esc(fmtCents(v));", "  if(f.type==='money')return (v===''||v==null)?'<span class=\"muted\">—</span>':esc(String(Number(v)/100));") },
    expect: ['金额在表格 / 编辑器 / 手机只读三处显示逐字相同'] },

  { n: 'D14 FAB 的页面闸门去掉（跑到别的 20 页也悬着一个「记一笔」）',
    apply: function (src) { return rep(src, "  if(p.id==='billing')h+=billFabHTML();\n", '  h+=billFabHTML();\n') },
    expect: ['[反向] 其余', '页真的零命中'] },

  { n: 'D15 mainCardAction 去掉 noNew 闸门（记账页长出第三颗新建钮）',
    apply: function (src) { return rep(src, "  if(v&&v.noNew)return '';                        // 【v73】声明了 noNew 的视图不出通用新建钮（本页有专用录入入口）\n", '') },
    // 【v73·复核修正】noNew 现在只压 flow / stats → 去掉闸门后长出来的是「新建流水」，
    //   打红的断言也随之改名（原「四个都空」已不成立）。
    expect: ['卡片头分布正确', '上述分布是真的渲染进了 DOM'] },

  { n: 'D16 billCatOptsFor 不再按方向过滤（支出表单里混进收入分类）',
    apply: function (src) { return rep(src, 'return data.billing.categories.filter(function(c){return !Number(c.archived)&&(!dir||c.dir===dir)})', 'return data.billing.categories.filter(function(c){return !Number(c.archived)})') },
    expect: ['支出表单只列支出方向分类'] },

  // ===== 【v73·复核补】运行时侧的四条（CSS/位置型断言只能断言文本，行为必须真跑）=====
  { n: 'D18 FAB 挪回 billflowHTML（切到账户/统计/账本就没有录入入口了）',
    apply: function (src) {
      var s1 = rep(src, "  if(p.id==='billing')h+=billFabHTML();\n", '');
      return rep(s1, "function billflowHTML(view){\n  var rows=rowsOf(view).slice();",
        "function billflowHTML(view){\n  var rows=rowsOf(view).slice();\n  var __fab=billFabHTML();");
    },
    expect: ['四个视图各有恰 1 个 FAB'] },

  { n: 'D19 删掉「右侧编辑面板打开时隐藏 FAB」（按钮真的浮在表单上）',
    apply: function (src) { return rep(src, '.nt.detail-open .bill-fab{display:none}\n', '') },
    expect: ['宽屏打开右侧编辑面板时 FAB 被隐藏'] },

  { n: 'D20 【关键】两层防线都拆掉、改成赋值之后纠（值已进数据，拦了个寂寞）',
    apply: function (src) {
      var G = "    if(ui.sel.ds==='billcat'&&k==='dir'&&rec.id&&rec.dir&&rec.dir!==el.value&&findById(data.billing.categories,rec.id)){\n      el.value=rec.dir;\n      toast('分类方向创建后不可改（会让历史统计口径整体翻转），需要新方向请新建一个分类');\n      return;\n    }\n";
      var FB = "  if(f&&f.key==='dir'&&rec&&rec.id&&rec.dir&&rec.dir!==String(el.value)&&findById(data.billing.categories,rec.id))return rec.dir;\n";
      if (src.indexOf(G) < 0) throw new Error('main guard not found');
      if (src.indexOf(FB) < 0) throw new Error('fallback guard not found');
      var s1 = src.replace(G, '').replace(FB, '');
      return rep(s1, '    rec[k]=nv;\n',
        "    rec[k]=nv;\n"
        + "    if(ui.sel.ds==='billcat'&&k==='dir'&&rec.id&&rec[k]&&rec[k]!==el.value&&findById(data.billing.categories,rec.id)){el.value=rec[k];return;}\n");
    },
    expect: ['端到端：已定方向的分类改方向被拦下', 'billcat.dir 创建后不可改（改了也不生效，且不报错）【billFieldVal 兜底】'] },

  { n: 'D22 遮罩的 z-index 降到 10（FAB 反过来浮在弹层上、还能点 → 必须靠命中测试才抓得住）',
    apply: function (src) { return rep(src, '.modal-backdrop{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(15,15,15,.42);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px 24px;z-index:80;overflow-y:auto}',
      '.modal-backdrop{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(15,15,15,.42);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px 24px;z-index:10;overflow-y:auto}') },
    expect: ['弹层打开时 FAB 被遮罩盖住'] },

  // ===== 【v73·复核修正】保存钮 disabled / noNew 分布的运行时侧 =====
  { n: 'D23 onInput 不再实时切换 disabled（填完金额保存钮仍是灰的 → 记不了账）',
    apply: function (src) { return rep(src, '    if(bsb)bsb.disabled=bbad;\n', '') },
    expect: ['填 17.68 后保存钮启用'] },

  { n: 'D24 保存钮初始不 disabled（空金额也能点保存 → 靠第二道防线弹 toast，但判据④失守）',
    apply: function (src) { return rep(src, '  var canSave=(amt0!==null&&amt0!==\'\'&&amt0>0);', '  var canSave=true;') },
    expect: ['保存钮初始禁用'] },

  { n: 'D26 把 account 塞进 MOBILE_CREATE（手机上能新建结构配置 = 违反 B-11 判据③）',
    apply: function (src) { return rep(src, '  entry:1};', '  entry:1,account:1};') },
    expect: ['[反向] account / billcat / ledger 都不在 MOBILE_CREATE（手机不能新建结构）'] },

  { n: 'D25 accounts 视图加回 noNew（账户页丢了「新建账户」）',
    apply: function (src) { return rep(src, "{key:'accounts',label:'账户',type:'accountBal',ds:'account',\n", "{key:'accounts',label:'账户',type:'accountBal',ds:'account',noNew:true,\n") },
    expect: ['卡片头分布正确'] },

  { n: 'D21 去掉 dir 拦截的「rec.dir 非空」条件（新建分类竟选不了方向）',
    apply: function (src) { return rep(src, "rec.id&&rec.dir&&rec.dir!==el.value&&findById(data.billing.categories,rec.id)){", "rec.id&&findById(data.billing.categories,rec.id)){") },
    expect: ['[反向] 新建分类（方向为空）能正常写入'] },

  { n: 'D17 billSubmit 把月游标切到**错误月份**（复现"记在别的月，保存完列表里看不到它"）',
    apply: function (src) { return rep(src, '  ui.bm=String(rec.date).slice(0,7);\n', "  ui.bm='1999-01';\n") },
    expect: ['保存后列表立刻出现该笔'] }
];

function runOne(file) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(__dirname, 'v73.js')],
      { env: Object.assign({}, process.env, { QA_APP: file }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.setEncoding('utf8'); p.stdout.on('data', function (d) { out += d });
    p.stderr.setEncoding('utf8'); p.stderr.on('data', function (d) { out += d });
    const t = setTimeout(function () { try { p.kill() } catch (e) { } }, 10 * 60 * 1000);
    p.on('close', function (code) { clearTimeout(t); resolve({ code: code, out: out }) });
  });
}
function summarize(out) {
  const m = out.match(/PASS (\d+) \/ FAIL (\d+)/);
  return m ? ('PASS ' + m[1] + ' / FAIL ' + m[2]) : '(无汇总行)';
}

(async function () {
  let bad = 0;
  const dirs = [];
  function mkapp(mutated) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbqamut33_'));
    dirs.push(dir);
    const f = path.join(dir, 'app.html');
    fs.writeFileSync(f, mutated, 'utf8');
    return f;
  }
  console.log('===== 基线（未变异）应全绿 =====');
  {
    const x = await runOne(APP);
    console.log('  v73.js exit=' + x.code + '  ' + summarize(x.out));
    if (x.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 变异自证结果不可信') }
  }
  for (const m of mutations) {
    let mutated;
    try { mutated = m.apply(real) } catch (e) { console.log('\n[!!] ' + m.n + ' 构造失败: ' + e.message); bad++; continue }
    if (mutated === real) { console.log('\n[!!] ' + m.n + ' 变异未生效'); bad++; continue }
    const r = await runOne(mkapp(mutated));
    const failLines = r.out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
    const caught = m.expect.every(function (x) { return failLines.some(function (l) { return l.indexOf(x) >= 0 }) });
    console.log('\n' + (r.code !== 0 && caught ? '[OK] ' : '[!!] ') + m.n);
    console.log('  exit=' + r.code + '  ' + summarize(r.out) + '  捕获 ' + failLines.length + ' 条');
    m.expect.forEach(function (x) {
      const hit = failLines.filter(function (l) { return l.indexOf(x) >= 0 })[0];
      console.log('  ↳ ' + (hit ? hit.trim().slice(0, 150) : '（未命中：' + x + '）'));
    });
    if (!(r.code !== 0 && caught)) bad++;
  }
  dirs.forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }) } catch (e) { } });
  console.log(bad
    ? ('\n===== 动态变异自证: ' + bad + ' 处未咬合 =====')
    : ('\n===== 动态变异自证: ' + mutations.length + '/' + mutations.length + ' 条均被捕获 ✅ ====='));
  process.exit(bad ? 1 : 0);
})();
