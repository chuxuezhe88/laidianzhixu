// _qa/_diag.js —— 临时诊断：并发跑指定 mut 套件，抓全部失效行（用完即删）
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DIR = __dirname;
const LIMIT = Number(process.argv[2] || 5);
const only = process.argv.slice(3);
const MISS_RE = /\[!!\]|锚点缺失|源串找不到|构造失败/;

function runOne(f) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(DIR, f)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', function (d) { out += d });
    p.stderr.on('data', function (d) { out += d });
    const t = setTimeout(function () { try { p.kill() } catch (e) { } }, 300000);
    p.on('close', function (code) {
      clearTimeout(t);
      const lines = out.split('\n');
      const miss = lines.filter(function (l) { return MISS_RE.test(l) })
        .map(function (l) { return l.replace(/\s+/g, ' ').trim().slice(0, 180) });
      const sum = (lines.filter(function (l) { return /变异自证:/.test(l) }).pop() || '').trim();
      resolve({ f: f, code: code, miss: miss, sum: sum, raw: out });
    });
  });
}

(async function () {
  const results = [];
  let i = 0;
  async function worker() {
    while (i < only.length) {
      const f = only[i++];
      const r = await runOne(f);
      results.push(r);
      const bad = r.code !== 0 || r.miss.length > 0;
      console.log((bad ? '❌ ' : '✅ ') + f + '  exit=' + r.code + '  ' + r.sum);
      if (bad) r.miss.slice(0, 6).forEach(function (m) { console.log('      ' + m) });
    }
  }
  const ws = [];
  for (let k = 0; k < LIMIT; k++) ws.push(worker());
  await Promise.all(ws);
  const bads = results.filter(function (r) { return r.code !== 0 || r.miss.length > 0 });
  console.log('\n===== 诊断: ' + results.length + ' 套件，红 ' + bads.length + ' =====');
  console.log('红名单: ' + bads.map(function (r) { return r.f }).join(' '));
})();
