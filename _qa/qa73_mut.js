// _qa/qa73_mut.js —— 【v73·记账·独立终验】变异测试（不复用工程师的 mut33）
// 目的：证明 qa73.js / qa73_money.js 的判据**不是自欺**——把实现改坏，必须变红。
// 每条变异都：① 锚点必须唯一命中（否则直接判「锚点失效」，不许静默跳过）
//            ② 真跑对应的套件 ③ 断言「按预期变红」的那几条断言名确实出现在 FAIL 行里。
// 用法：node _qa/qa73_mut.js            跑全部
//       node _qa/qa73_mut.js D3         只跑某条
// ⚠️ 刻意排除的等价变异体（杀不死，写进来只会充数）：
//   · Math.round(Number(s)*100)：在两位小数输入域内与字符串切分**数值等价**（0.29 也只有 round 才对）
//   · 把 `c===null` 改成 `c==null`：parseCents 只返回 null / '' / 数字，两者同义
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const OUT = path.join(__dirname, 'out');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.argv[2] || '';

const MUTS = [
  // ---------------- 静态判据组（qa73_money.js，Node 内直接跑函数）----------------
  {
    id: 'S1', kind: 'static', suite: 'money',
    why: 'parseCents 改成 Math.floor(Number(s)*100)（截断类实现）',
    find: '  var cents=Number(ip)*100+Number(fp);',
    rep: '  var cents=Math.floor(Number(s)*100);',
    expect: ['0.29']
  },
  {
    id: 'S2', kind: 'static', suite: 'money',
    why: '把「最多两位小数」的正则放宽成任意位小数（1.005 不再被拒）',
    find: 'if(!/^-?\\d{1,9}(\\.\\d{0,2})?$/.test(s))return null;',
    rep: 'if(!/^-?\\d{1,9}(\\.\\d+)?$/.test(s))return null;',
    expect: ['非法']
  },
  {
    id: 'S3', kind: 'static', suite: 'money',
    why: 'fmtCents 改成 String(n/100)（100 分显示成 "1"，丢两位小数）',
    find: "  return (neg?'-':'')+((opt&&opt.yen)?'¥':'')+ips+'.'+(fp<10?'0':'')+fp;",
    rep: "  return (neg?'-':'')+String(n/100);",
    expect: ['1.00']
  },
  {
    id: 'S4', kind: 'static', suite: 'money',
    why: '在账户渲染器里自己 += 金额（第二处求和口径）',
    find: "    if(a.kind)h+='<span class=\"muted\" style=\"font-size:12px\">'+esc(String(a.kind))+'</span>';",
    rep: "    if(a.kind)h+='<span class=\"muted\" style=\"font-size:12px\">'+esc(String(a.kind))+'</span>';\n" +
      "    var _t=0;rows.forEach(function(x){if(x.dir==='out')_t+=Number(x.amount)});h+=fmtCents(_t);",
    expect: ['第二处']
  },
  {
    id: 'S5', kind: 'static', suite: 'money',
    why: '给 account SCHEMA 加 balance 字段（把派生值写进记录）',
    find: "  {key:'opening',label:'期初余额'",
    rep: "  {key:'balance',label:'余额'},\n  {key:'opening',label:'期初余额'",
    expect: ['balance']
  },
  // ---------------- 动态行为组（qa73.js 宽屏）----------------
  {
    id: 'D1', kind: 'dyn', suite: 'wide',
    why: 'dayTotals 把转账（move）计进 out',
    find: "    else if(r.dir==='out')map[d].out+=a;",
    rep: "    else map[d].out+=a;",
    expect: ['组头「支」']
  },
  {
    // ⚠️ 这里刻意**不**用「把日期比较器翻成升序」当变异体：实测它是等价变异体 ——
    //   分组的组序由 dayTotals 自己的降序排序决定，日期比较器只影响桶的插入顺序，
    //   而桶是按日期分开的 → 对渲染结果不可观测（我实测过一次，0 条变红，故剔除）。
    id: 'D2', kind: 'dyn', suite: 'wide',
    why: '同一天内的时间比较器翻成升序（组内最近的排到最下面）',
    find: '      return ta<tb?1:(ta>tb?-1:0);',
    rep: '      return ta<tb?-1:(ta>tb?1:0);',
    expect: ['同一天内按 time 倒序']
  },
  {
    id: 'D2b', kind: 'dyn', suite: 'wide',
    why: 'dayTotals 的分组排序翻成升序（今天沉到最下面）',
    find: '  out.sort(function(x,y){return x.date<y.date?1:(x.date>y.date?-1:0)});',
    rep: '  out.sort(function(x,y){return x.date<y.date?-1:(x.date>y.date?1:0)});',
    expect: ['日期倒序']
  },
  {
    id: 'D3', kind: 'dyn', suite: 'wide',
    why: 'FAB 闸门去掉 p.id===\'billing\'（其余 20 页也长按钮）',
    find: "  if(p.id==='billing')h+=billFabHTML();",
    rep: '  h+=billFabHTML();',
    expect: ['零命中']
  },
  {
    id: 'D4', kind: 'dyn', suite: 'wide',
    why: '保存钮 canSave 恒 true（空金额也能点）',
    find: "  var canSave=(amt0!==null&&amt0!==''&&amt0>0);",
    rep: '  var canSave=true;',
    expect: ['打开弹层金额为空']
  },
  {
    id: 'D5', kind: 'dyn', suite: 'wide',
    why: 'billSubmit 删掉 c===\'\'||c<=0 那层判断（只靠 DOM disabled）',
    find: "  if(c===''||c<=0){toast('金额要大于 0');return false}",
    rep: '',
    expect: ['第二道防线']
  },
  {
    id: 'D6', kind: 'dyn', suite: 'wide',
    why: 'acctBalance 跟随月游标（余额变成「本月余额」）',
    find: '    if(!e||isGone(e))return;',
    rep: "    if(!e||isGone(e))return;\n    if(String(e.date||'').slice(0,7)!==billMonthCur())return;",
    expect: ['余额不跟月游标']
  },
  {
    id: 'D7', kind: 'dyn', suite: 'wide',
    why: '删除确认无条件弹出（宽屏删流水也开始确认）',
    find: "  if(ds!=='entry'||mobileViewOn()){if(!confirm(",
    rep: '  if(true){if(!confirm(',
    expect: ['宽屏删流水不弹确认']
  },
  {
    id: 'D8', kind: 'dyn', suite: 'wide',
    why: '给 accounts 视图加 noNew（P0 无法新建账户）',
    find: "  {key:'accounts',label:'账户',type:'accountBal',ds:'account',",
    rep: "  {key:'accounts',label:'账户',type:'accountBal',ds:'account',noNew:true,",
    expect: ['卡片头分布']
  },
  {
    id: 'D9', kind: 'dyn', suite: 'wide',
    why: 'billSubmit 存的是元（浮点 17.68）而不是整数分',
    find: "  var rec={id:uid(),date:d.date||todayStr(),time:'',dir:dir,amount:c,",
    rep: "  var rec={id:uid(),date:d.date||todayStr(),time:'',dir:dir,amount:Number(d.amount),",
    expect: ['写 1768 分']
  },
  // ---------------- 空态组（emptyText 在 42 个视图上生效，改它等于改全站空态） ----------------
  {
    id: 'E1', kind: 'dyn', suite: 'wide',
    why: '搜索分支去掉 view.ds 判据（不吃搜索的视图也会说"没有匹配…清空搜索框"）',
    find: 'if(q&&view&&view.ds)return',
    rep: 'if(q)return',
    expect: ['① 无 ds 视图']
  },
  {
    id: 'E2', kind: 'dyn', suite: 'wide',
    why: '搜索分支整条失效（有 ds 的视图搜 0 条时回落到「本月还没有流水」）',
    find: 'if(q&&view&&view.ds)return',
    rep: 'if(false)return',
    expect: ['② 有 ds 视图']
  },
  {
    id: 'E3', kind: 'dyn', suite: 'wide',
    why: '搜索文案不再 esc() 转义（关键词直出 innerHTML）',
    find: "'没有匹配「'+esc(q)+'」的记录",
    rep: "'没有匹配「'+q+'」的记录",
    expect: ['④ 搜索词转义']
  },
  // ---------------- 窄屏组 ----------------
  {
    id: 'D10', kind: 'dyNNarrow', suite: 'narrow',
    why: 'MOBILE_CREATE 放开 account / ledger（窄屏能新建结构配置）',
    find: 'var MOBILE_CREATE={action:1,habitlog:1,note:1,qa:1,',
    rep: 'var MOBILE_CREATE={action:1,habitlog:1,note:1,qa:1,account:1,ledger:1,',
    expect: ['写权限']
  },
  {
    id: 'D11', kind: 'dynNarrow', suite: 'narrow',
    why: 'MOBILE_WRITE 去掉 entry（窄屏记不了账）',
    find: "  entry:'*'};\nvar MOBILE_CREATE=",
    rep: "  };\nvar MOBILE_CREATE=",
    expect: ['写权限']
  }
];

function runSuite(suite, appPath) {
  const env = Object.assign({}, process.env, { QA_APP: appPath });
  const args = suite === 'money'
    ? [path.join(__dirname, 'qa73_money.js')]
    : [path.join(__dirname, 'qa73.js')].concat(suite === 'narrow' ? ['narrow'] : []);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', env: env, timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
  return (r.stdout || '') + (r.stderr || '');
}
function fails(out) {
  return out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 })
    .map(function (l) { return l.replace(/^\s*\[FAIL\]\s*/, '') });
}

const src = fs.readFileSync(APP, 'utf8');
let caught = 0, survived = [], broken = 0;
const rows = [];
MUTS.forEach(function (m) {
  if (ONLY && ONLY !== m.id) return;
  const n = src.split(m.find).length - 1;
  if (n !== 1) {
    broken++;
    console.log('  [ANCHOR] ' + m.id + ' 锚点命中 ' + n + ' 次（必须恰 1）-> ' + m.find.slice(0, 60));
    return;
  }
  const mut = src.replace(m.find, m.rep);
  const f = path.join(OUT, 'mut_' + m.id + '.html');
  fs.writeFileSync(f, mut, 'utf8');
  let out = '';
  try { out = runSuite(m.suite, f) } finally { try { fs.rmSync(f, { force: true }) } catch (e) { } }
  const fl = fails(out);
  const hit = (m.expect || []).every(function (e) {
    return fl.some(function (x) { return x.indexOf(e) >= 0 });
  });
  if (fl.length > 0 && hit) caught++;
  else survived.push({ id: m.id, fails: fl.length, expect: m.expect, sample: fl.slice(0, 3) });
  rows.push({ id: m.id, why: m.why, red: fl.length, hit: hit, sample: fl.slice(0, 3) });
  console.log('  [' + (fl.length > 0 && hit ? 'CAUGHT' : 'MISSED') + '] ' + m.id
    + ' 变红 ' + fl.length + ' 条  ' + m.why);
  fl.slice(0, 3).forEach(function (x) { console.log('        ↳ ' + x.slice(0, 96)) });
});

console.log('\n===== 变异汇总 =====');
console.log('  变体 ' + rows.length + ' 条（静态断言组 S ' + rows.filter(function (r) { return /^S/.test(r.id) }).length
  + ' + 行为组 D ' + rows.filter(function (r) { return /^D/.test(r.id) }).length
  + ' + 空态组 E ' + rows.filter(function (r) { return /^E/.test(r.id) }).length + '）'
  + '　捕获 ' + caught + '　存活 ' + survived.length + '　锚点失效 ' + broken);
if (survived.length) {
  console.log('  ❌ 存活（判据不够硬）：');
  survived.forEach(function (s) { console.log('    ' + s.id + ' 期望含 ' + JSON.stringify(s.expect) + ' 实际 FAIL ' + s.fails) });
}
console.log(survived.length === 0 && broken === 0 ? '  ✅ 全部变红并按预期命中' : '  ❌ 有变异未被捕获');
process.exit(survived.length === 0 && broken === 0 ? 0 : 1);
