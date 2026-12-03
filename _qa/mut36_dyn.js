// _qa/mut36_dyn.js —— 【M1】port36（宿主数据文件端到端契约）的变异自证
//
// 口径同其他 *_dyn：每条形变体跑一次 port36，对应断言必须变红。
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
    n: 'D1 启动不读宿主（doc_read 被跳过）',
    from: '    return b.readDoc();',
    to: '    return Promise.resolve(null);',
    expect: ['宿主数据被页面真正用上']
  },
  {
    n: 'D2 落盘不走宿主（writeDoc 被短路）',
    from: '    p=HOST.bridge.writeDoc(JSON.stringify(data,null,2)).then(function(info){',
    to: '    p=Promise.resolve(null).then(function(info){',
    expect: ['有落盘调用']
  },
  {
    n: 'D3 认不出 Tauri（runMode 少了 __TAURI__ 分支）',
    from: "  if(window.__TAURI__&&window.__TAURI__.core)return 'shell';\n",
    to: '',
    expect: ['当前运行方式：桌面应用']
  }
];

function runOne(file) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(__dirname, 'port36.js')],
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
    const tmp = path.join(os.tmpdir(), 'wbqa_mut36_' + (++idx) + '_' + Date.now() + '.html');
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
