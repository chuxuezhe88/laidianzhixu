// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut33.js —— 【v73·记账】静态变异自证（跑 data.js，秒级）
// 目的：证明 data.js 里 v73 新增的断言**真的在守东西** —— 把实现改坏一处，看对应断言是否变红。
//   改不红 = 断言是假的 / 等价变异体，必须报出来（本项目已出现过恒真断言、注释喂饱正则两种假绿）。
// 用法：node _qa/mut33.js
'use strict';
const fs = require('fs');
const path = require('path');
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
  // —— emptyText 三态（终验修正）——
  { n: 'M39 删掉 emptyText 的「只有搜索」分支（回到只看筛选的老毛病）',
    apply: function (src) { return rep(src, "  if(q&&view&&view.ds)return '没有匹配「'+esc(q)+'」的记录，换个关键词，或清空搜索框。';\n", '') },
    expect: ['[搜索] 搜不到时文案含关键词', '[搜索] 搜不到时**不得**回落到「还没有流水」原文案'] },

  { n: 'M40 搜索分支去掉 esc()（关键词直出 innerHTML = 注入点）',
    apply: function (src) { return rep(src, "if(q&&view&&view.ds)return '没有匹配「'+esc(q)+'」", "if(q&&view&&view.ds)return '没有匹配「'+q+'」") },
    expect: ['[搜索] 关键词必须转义后才进文案', '[反向] 搜索分支不得直出未转义的 q'] },

  { n: 'M43 搜索分支去掉 &&view&&view.ds（向不吃搜索的视图说「没有匹配「x」的记录」）',
    apply: function (src) { return rep(src, "if(q&&view&&view.ds)return '没有匹配「'", "if(q)return '没有匹配「'") },
    expect: ['[无 ds] 不吃搜索的视图收到搜索文案是假话', 'emptyText 的搜索分支要求 view.ds', 'emptyText 四分支顺序'] },

  { n: 'M41 删掉「搜索+筛选」合并分支（只报搜不到，用户忘了自己还开着筛选）',
    apply: function (src) { return rep(src, "  if(q&&f)return '没有同时符合搜索与筛选条件的记录，试试清空搜索或清除筛选。';\n", '') },
    expect: ['[搜索+筛选] 同时成立给合并文案'] },

  { n: 'M42 搜索不做 trim（纯空格被当成有搜索，空态谎报「没有匹配「 」」）',
    apply: function (src) { return rep(src, "var q=String(ui.search==null?'':ui.search).replace(/^\\s+|\\s+$/g,'');", "var q=String(ui.search==null?'':ui.search);") },
    expect: ['[搜索] 只有空白字符的搜索 = 没搜索', 'emptyText 读 ui.search 并按 trim 口径规整'] },

  { n: 'M1 STRUCT.groups.billing 删掉 entries 键（流水数据集整个消失）',
    apply: function (src) { return rep(src, "billing:['ledgers','accounts','categories','entries']", "billing:['ledgers','accounts','categories']") },
    expect: ['A1 STRUCT.groups.billing 精确为'] },

  { n: 'M2 SCHEMA.billcat.dir 的 options 换成 BILL_ACCT_KINDS（方向词表被偷换）',
    apply: function (src) { return rep(src, "{key:'dir',label:'方向',type:'select',options:BILL_DIRS,required:true}", "{key:'dir',label:'方向',type:'select',options:BILL_ACCT_KINDS,required:true}") },
    expect: ['A2 billcat.dir 选项走 BILL_DIRS'] },

  { n: 'M3 entry.amount 从 money 改回 number（单位从分悄悄变成元）',
    apply: function (src) { return rep(src, "{key:'amount',label:'金额',type:'money',required:true}", "{key:'amount',label:'金额',type:'number',required:true}") },
    expect: ['A3 全库 money 字段字面量恰 2 处'] },

  { n: 'M4 TITLE 删掉 ledger（账本详情标题空白）',
    apply: function (src) { return rep(src, "ledger:'name',account:'name',billcat:'name'};", "account:'name',billcat:'name'};") },
    expect: ['A4 TITLE 登记 ledger/account/billcat'] },

  { n: 'M5 DATE_F 删掉 entry（日历落不了格 + 默认排序拿不到主日期）',
    apply: function (src) { return rep(src, "\n  entry:'date'};", '\n  };') },
    expect: ['A4 DATE_F.entry === date'] },

  { n: 'M6 DATE_F 顺手给 ledger 登记 ' + "'order'" + '（把"排序字段"当主日期用）',
    apply: function (src) { return rep(src, "\n  entry:'date'};", "\n  entry:'date',ledger:'order'};") },
    expect: ['A4 [反向] ledger/account/billcat 不得进 DATE_F'] },

  { n: 'M7 SYNC_TYPES 漏登 billing/entries（云同步静默跳过，不报错）',
    apply: function (src) { return rep(src, ",'billing/entries':'B'}", '}') },
    expect: ['A5 SYNC_TYPES billing/entries'] },

  { n: 'M8 billing 种子段挪到 sample 标记循环**之前**（清空示例会把内建分类删掉）',
    apply: function (src) {
      if (src.indexOf(SAMPLE_LOOP) < 0) throw new Error('sample 循环找不到');
      const s1 = src.replace(SAMPLE_LOOP, '');
      return rep(s1, '  return s;\n}', SAMPLE_LOOP + '  return s;\n}');
    },
    expect: ['A6 billing 种子段在 sample 标记循环'] },

  { n: 'M9 BILL_CATS_OUT 删掉「餐饮」（内建分类数量漂移）',
    apply: function (src) { return rep(src, "{name:'餐饮',icon:'food'},", '') },
    expect: ['A7 BILL_CATS_OUT 14 项'] },

  { n: 'M10 setOverHTML 删掉「流水」一行（概览看不到流水真的进库了）',
    apply: function (src) { return rep(src, "['流水',data.billing.entries.length],\n", '') },
    expect: ["A8 setOverHTML 含 ['流水'"] },

  { n: 'M11 acctBalance 不再加期初（余额公式被改坏：开户就有钱/欠钱全错）',
    apply: function (src) { return rep(src, "  var bal=acc?(Number(acc.opening)||0):0;", '  var bal=0;') },
    expect: ['A9 余额公式'] },

  // 【理由更正】原写「17.68*100 会得到 1767 分」是错的（Math.round 会归到 1768）。
  //   这条变异真正咬的是「字符串切分 + 整数运算」这个形态本身（A10 的静态锚就是它）。
  { n: 'M12 parseCents 换回 Math.round(Number(s)*100)（同一输入域内数值等价，形态不同）',
    apply: function (src) { return rep(src, '  var cents=Number(ip)*100+Number(fp);    // 整数 × 整数 + 整数 → 精确',
      '  var cents=Math.round(Number(s)*100);') },
    expect: ['A10 parseCents 用字符串切分'] },

  { n: 'M13 normMoneyFields 改成 *100（已按分存好的 1768 被放大成 176800）',
    apply: function (src) { return rep(src, 'r[k]=Math.round(n);                           // 只取整，不乘 100', 'r[k]=Math.round(n*100);') },
    expect: ['A10 [反向] normMoneyFields 只取整'] },

  { n: 'M14 fmtCents 换回 toLocaleString（与存储不同源的第二套换算）',
    apply: function (src) { return rep(src, "  var ip=Math.floor(n/100),fp=n%100;      // 整数除法 / 取模：对整数精确", '  var ip=0,fp=0;') },
    expect: ['A11 fmtCents 用 /100 与 %100'] },

  { n: 'M15 viewBodyHTML 的 billflow 分支挪到末条 return tblHTML(v) 之后（静默变表格）',
    apply: function (src) { return rep(src, "  if(v.type==='billflow')return billflowHTML(v);\n", '') },
    expect: ['A14 billflow 分支存在且'] },

  { n: 'M16 VFILTER_EXTRA 把 ledgerId 塞进 entry 的筛选维度（弹层与筛选条两套状态打架）',
    apply: function (src) { return rep(src, "entry:['dir','accountId','categoryId']", "entry:['dir','accountId','categoryId','ledgerId']") },
    expect: ['A16 [反向] entry 的筛选维度里**不得**出现 ledgerId'] },

  { n: 'M17 vfilterDimsOf 去掉指定 ds !== entry 的排除（2020 年的支出被判「逾期」）',
    // 【v85】判据改为「主日期非 noDue」，锚点同步：if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')
    apply: function (src) { return rep(src, "if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due'", "if(_dfK&&_dfF&&!_dfF.noDue)out.push({key:'due'") },
    expect: ['A16 due 分支 = 主日期非 noDue 且非 entry'] },

  { n: 'M18 MOBILE_WRITE 顺手放开 account（手机上改结构 = 一次影响全部历史流水）',
    // 【v97】白名单收尾行改为 task:['status','completedAt']};（routineplan 已随作息删除）
    apply: function (src) { return rep(src, "task:['status','completedAt']};", "task:['status','completedAt'],account:'*'};") },
    expect: ['A17 [反向] MOBILE_WRITE 不含 account'] },

  { n: 'M19 LABELERS.entry.dir 漏登记（列表/详情显示原始英文 out/in/move）',
    apply: function (src) { return rep(src, "entry:{dir:optLabel(BILL_DIRS),categoryId:billCatName", 'entry:{categoryId:billCatName') },
    expect: ['A18 LABELERS.entry.dir'] },

  { n: 'M20 把一处 var 改成 const（破纯 ES5 红线）',
    apply: function (src) { return rep(src, 'var BILL_SRC=[', 'const BILL_SRC=[') },
    expect: ['A19 纯 ES5'] },

  { n: 'M21 GROUPS 把「生活」插到最前（既有 4 组位置被搬动 = 违反 N6）',
    apply: function (src) { return rep(src, "var GROUPS=['成长','角色','内容','系统','生活'];", "var GROUPS=['生活','成长','角色','内容','系统'];") },
    expect: ['A20 [反向] 既有 4 组位置不变'] },

  { n: 'M22 种子期初写成「元」（opening:1000 本意 1000.00 元，实际变成 10.00 元）',
    apply: function (src) { return rep(src, 'opening:100000,note:', 'opening:1000.00,note:') },
    expect: ['[反向] billing 种子段金额全是整数分'] },

  { n: 'M23 mainCardAction 的 noNew 闸门写成多行 if 块（data.js 用非贪婪截取函数体 → 卡片头断言假红）',
    apply: function (src) { return rep(src, "  if(v&&v.noNew)return '';", "  if(v&&v.noNew){\n    return '';\n  }") },
    // ⚠️ 多行 if 块并不会打断 data.js 的函数体截取（']) }' 带缩进，'\n}' 匹配不到）——
    //   真正的守门是 E9「闸门必须是一行」这条静态锚。原来我把 expect 指向卡片头断言，
    //   实测咬不住（等价变异体），已改为指向真正会变红的那一条。
    expect: ['E9 mainCardAction 的 noNew 闸门是**一行**语句'] },

  { n: 'M24 删掉 panelInput 的 data-last（首次输错会被还原成空串而不是原金额）',
    apply: function (src) { return rep(src, "      +' data-last=\"'+esc(v===''||v==null?'':String(v))+'\"'\n", '') },
    expect: ['panelInput money 分支渲染时输出 data-last'] },

  // ===== 【v73·复核补】A21 / A22 / A23 三条"加固型"断言各自的杀手 =====
  { n: 'M26 z-index 55 → 65（FAB 会压在侧栏导航上）',
    apply: function (src) { return rep(src, 'z-index:55;', 'z-index:65;') },
    expect: ['A22 [数值比较] FAB 的 z 严格小于侧栏'] },

  { n: 'M27 删掉「右侧编辑面板打开时隐藏 FAB」的规则（按钮浮在表单输入框上）',
    apply: function (src) { return rep(src, '.nt.detail-open .bill-fab{display:none}\n', '') },
    expect: ['A22 有「右侧编辑面板打开时隐藏 FAB」的规则'] },

  { n: 'M28 遮挡规则改成挪位（right/bottom 改值）而不是隐藏 —— 按钮会跳动',
    apply: function (src) { return rep(src, '.nt.detail-open .bill-fab{display:none}', '.nt.detail-open .bill-fab{right:430px}') },
    expect: ['A22 [反向] 该规则用的是 display:none'] },

  { n: 'M29 删掉 bottom 的纯 px 兜底（不支持 env() 的环境里 bottom 变 auto → 按钮飞到顶部）',
    apply: function (src) { return rep(src, 'bottom:20px;bottom:calc(20px + env(safe-area-inset-bottom));', 'bottom:calc(20px + env(safe-area-inset-bottom));') },
    expect: ['A22 .bill-fab 的 bottom 写了两遍'] },

  { n: 'M30 hover 改回硬编码 #1a72c9（换主题后与主按钮不再同源）',
    apply: function (src) { return rep(src, '.bill-fab:hover{filter:brightness(1.08)}', '.bill-fab:hover{background:#1a72c9}') },
    expect: ['A22 [反向] FAB 的 hover 不用硬编码'] },

  { n: 'M31 FAB 的闸门从 p.id 改成无条件（跑到别的 20 页也悬着一个「记一笔」）',
    apply: function (src) { return rep(src, "  if(p.id==='billing')h+=billFabHTML();\n", '  h+=billFabHTML();\n') },
    expect: ['E4 FAB 的闸门在 bodyHTML 且按 p.id 判定'] },

  { n: 'M32 【关键】把 dir 拦截挪到 rec[k]= 赋值**之后**（值已进数据，拦了个寂寞）',
    apply: function (src) {
      var G = "    if(ui.sel.ds==='billcat'&&k==='dir'&&rec.id&&rec.dir&&rec.dir!==el.value&&findById(data.billing.categories,rec.id)){\n      el.value=rec.dir;\n      toast('分类方向创建后不可改（会让历史统计口径整体翻转），需要新方向请新建一个分类');\n      return;\n    }\n";
      if (src.indexOf(G) < 0) throw new Error('guard block not found');
      var s1 = src.replace(G, '');
      return rep(s1, '    rec[k]=nv;\n',
        "    rec[k]=nv;\n"
        + "    if(ui.sel.ds==='billcat'&&k==='dir'&&rec.id&&rec[k]&&rec[k]!==el.value&&findById(data.billing.categories,rec.id)){el.value=rec[k];return;}\n");
    },
    expect: ['A23 [位置型] 拦截在 rec[k]= 赋值**之前**'] },

  { n: 'M33 去掉 dir 拦截的「rec.dir 非空」条件（新建分类永远选不了方向）',
    apply: function (src) { return rep(src, "rec.id&&rec.dir&&rec.dir!==el.value&&findById(data.billing.categories,rec.id)){", "rec.id&&findById(data.billing.categories,rec.id)){") },
    expect: ['A23 拦截条件含 rec.dir 非空'] },

  { n: 'M34 vfilterDimsOf 的 due 分支改成 if(false)（所有 ds 都没了截止态筛选）',
    apply: function (src) { return rep(src, "if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due'", "if(false)out.push({key:'due'") },
    expect: ['A21 [反向] task 仍含 due'] },

  { n: 'M35 把整个 due 分支删掉（同上，且是另一种常见"简化"）',
    apply: function (src) { return rep(src, "  if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due',label:vfilterLabel('due'),opts:DUE_STATE_OPTS});\n", '') },
    expect: ['A21 [反向] task 仍含 due'] },

  // ===== 【v73·复核修正】保存钮 disabled 与 noNew 分布 =====
  { n: 'M36 canSave 恒为 true（保存钮永远可点，PRD B-02 ④ 失守）',
    apply: function (src) { return rep(src, "  var canSave=(amt0!==null&&amt0!==''&&amt0>0);", '  var canSave=true;') },
    expect: ['E5 canSave 的判据'] },

  { n: 'M37 onInput 不再实时切换 disabled（填了金额也点不动保存）',
    apply: function (src) { return rep(src, '    if(bsb)bsb.disabled=bbad;\n', '') },
    expect: ['E5 onInput 实时切换保存钮的 disabled'] },

  { n: 'M38 accounts 视图加回 noNew（P0 从此无法新建账户）',
    apply: function (src) { return rep(src, "{key:'accounts',label:'账户',type:'accountBal',ds:'account',\n", "{key:'accounts',label:'账户',type:'accountBal',ds:'account',noNew:true,\n") },
    expect: ['E8 noNew 恰 2 处'] },

  { n: 'M25 primary：onChange 直接写 el.value 绕开 billFieldVal（金额存成字符串元）',
    apply: function (src) { return rep(src, '    var nv=billFieldVal(f,el,rec);\n    if(nv===null)return;                  // 非法金额：不写入（billFieldVal 已 toast + 还原控件）\n    rec[k]=nv;',
      '    rec[k]=(f&&f.type===\'number\')?(el.value===\'\'?\'\':Number(el.value)):el.value;') },
    expect: ['onChange 的金额写回走 billFieldVal 唯一出口'] }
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
    console.log('  ↳ ' + (hit ? hit.trim().slice(0, 140) : '（未命中：' + x + '）'));
  });
  if (!(r.code !== 0 && caught)) bad++;
}

console.log(bad
  ? ('\n===== 静态变异自证: ' + bad + ' 处未咬合 =====')
  : ('\n===== 静态变异自证: ' + mutations.length + '/' + mutations.length + ' 条均被捕获 ✅ ====='));
process.exit(bad ? 1 : 0);
