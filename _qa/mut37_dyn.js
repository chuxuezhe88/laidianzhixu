// _qa/mut37_dyn.js —— 【M2】port37（外链与导出端到端契约）的变异自证
//
// 口径同其他 *_dyn：每条形变体跑一次 port37，对应断言必须变红。
//   ⚠️ 不要用 `grep ✅` 判断本套件是否通过 —— 每个变异体自己都会打 ✅。
//      只看退出码，或跑 `node _qa/mut_audit.js`。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

const MUT = [
  {
    // 【v87】backupAs 已并入 exportJSON：宿主分支现在只有 exportJSON 里那一处（文件名无「-备份」前缀）
    n: 'D1 导出不走系统能力（exportJSON 的宿主分支被短路）',
    from: "  if(store.mode==='host'&&HOST.bridge&&HOST.bridge.saveText){",
    to: "  if(false){",
    expect: ['导出走了系统能力']
  },
  {
    n: 'D2 外链不拦截（onClick 里的宿主分支被删）',
    from: "  if(store.mode==='host'&&HOST.bridge&&HOST.bridge.openUrl){",
    to: "  if(false&&HOST.bridge&&HOST.bridge.openUrl){",
    expect: ['外链走了系统能力']
  },
  {
    n: 'D3 导出成功后不给反馈（toast 被删）',
    from: "        HOST.lastExport=fp;\n        toast('已导出到 '+fp);",
    to: "        HOST.lastExport=fp;",
    expect: ['导出后给了明确反馈']
  }
];

function runOne(file) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(__dirname, 'port37.js')],
      { env: Object.assign({}, process.env, { QA_APP: file }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', function (d) { out += d });
    p.stderr.on('data', function (d) { out += d });
    const t = setTimeout(function () { try { p.kill() } catch (e) { } }, 180000);
    p.on('close', function (code) {
      clearTimeout(t);
      const fails = out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 })
        .map(function (l) { return l.replace(/\s+/g, ' ').trim() });
      resolve({ code: code, fails: fails, out: out });
    });
  });
}

(async function () {
  console.log('===== 基线（未变异）应全绿 =====');
  const base = await runOne(APP);
  const baseLine = (base.out.split('\n').filter(function (l) { return l.indexOf('结果:') >= 0 }).pop() || '').trim();
  console.log('  ' + baseLine);
  let bad = 0;
  if (base.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 自证结果不可信') }

  let idx = 0;
  for (const m of MUT) {
    console.log('\n===== ' + m.n + ' =====');
    if (real.indexOf(m.from) < 0) {
      bad++;
      console.log('  [!!] 变异源串找不到');
      continue;
    }
    const mutated = real.replace(m.from, function () { return m.to });
    const tmp = path.join(os.tmpdir(), 'wbqa_mut37_' + (++idx) + '_' + Date.now() + '.html');
    fs.writeFileSync(tmp, mutated, 'utf8');
    let r;
    try { r = await runOne(tmp) } finally { try { fs.unlinkSync(tmp) } catch (e) { } }

    const caught = m.expect.every(function (x) {
      return r.fails.some(function (l) { return l.indexOf(x) >= 0 });
    });
    if (r.code === 0) {
      bad++;
      console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！');
    } else if (!caught) {
      bad++;
      console.log('  [!!] 未命中：' + JSON.stringify(m.expect));
      r.fails.slice(0, 4).forEach(function (l) { console.log('    ↳ ' + l) });
    } else {
      console.log('  [OK] exit=' + r.code + '  捕获 ' + r.fails.length + ' 条');
    }
  }

  console.log('\n' + (bad
    ? '===== 动态变异自证: ' + bad + ' 处未咬合 ====='
    : '===== 动态变异自证: ' + MUT.length + '/' + MUT.length + ' 均被捕获 ✅ ====='));
  process.exit(bad ? 1 : 0);
})();
