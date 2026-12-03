// _qa/brand_p1.js —— 改名后的老库迁移行为断言（无头 Edge 跑真实 normalize）
//
// 为什么单开一个套件：
//   改名唯一的**数据风险**是 settings.name 迁移。静态断言只能证明"那一行长这样"，
//   证明不了「旧默认名会变、自定义名不会变、空串不会被写回」。而这三件事一旦错，
//   用户的显示名会被悄悄改掉，且没有任何报错。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

let s = fs.readFileSync(APP, 'utf8');

const API = [
  'function __qaExpose(){',
  '  window.__api={normalize:normalize,APP_NAME:APP_NAME,APP_NAME_LEGACY:APP_NAME_LEGACY,',
  '    exportJSON:exportJSON};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

s = s.replace('/* QA-EXPOSE-ANCHOR */', API + '\n/* QA-EXPOSE-ANCHOR */');

const PROBE = String.raw`
(function(){
  var t=0;
  (function poll(){
    if(window.__qaReady&&window.__api){run();return}
    if(t++>400)return;
    setTimeout(poll,20);
  })();
  function run(){
    setTimeout(function(){
      var A=window.__api,R={checks:[]};
      function chk(n,ok,got){R.checks.push({n:n,ok:!!ok,got:got})}
      try{
        chk('常量已就位',A.APP_NAME==='来点秩序'&&A.APP_NAME_LEGACY==='我的工作生活台',
          [A.APP_NAME,A.APP_NAME_LEGACY]);

        // ① 旧默认名 → 新名
        var n1=A.normalize({settings:{name:A.APP_NAME_LEGACY}});
        chk('旧默认名迁移为新名',n1.settings.name===A.APP_NAME,n1.settings.name);

        // ② 自定义名不被覆盖（这是最容易写错的一条：不能写成 !name 或 includes）
        var n2=A.normalize({settings:{name:'我的自定义名'}});
        chk('自定义名原样保留',n2.settings.name==='我的自定义名',n2.settings.name);

        // ③ 相似但不等于旧默认名的，也不许碰
        var n3=A.normalize({settings:{name:A.APP_NAME_LEGACY+'(2)'}});
        chk('近似名不被误改',n3.settings.name===A.APP_NAME_LEGACY+'(2)',n3.settings.name);

        // ④ 空串保持空串：显示层兜底，但不写回（保留"用户清空"的语义）
        var n4=A.normalize({settings:{name:''}});
        chk('空串不被写回成新名',n4.settings.name==='',JSON.stringify(n4.settings.name));

        // ⑤ 幂等
        var n5=A.normalize(n1);
        chk('二次 normalize 结果不变（幂等）',n5.settings.name===A.APP_NAME,n5.settings.name);

        // ⑥ 缺 settings 的老库 → 用新默认名
        var n6=A.normalize({});
        chk('缺 settings 时落到新默认名',n6.settings.name===A.APP_NAME,n6.settings.name);

        // ⑦ 迁移不碰其它 settings 键
        var n7=A.normalize({settings:{name:A.APP_NAME_LEGACY,timeFmt:'12',weekStartDay:'sun'}});
        chk('迁移不影响其它 settings 键',
          n7.settings.timeFmt==='12'&&n7.settings.weekStartDay==='sun',
          [n7.settings.timeFmt,n7.settings.weekStartDay]);
      }catch(e){R.err=e.message+' | '+(e.stack||'').split('\n')[1]}
      var pre=document.createElement('pre');pre.id='__qa_out';pre.textContent=JSON.stringify(R);
      document.body.appendChild(pre);
    },700);
  }
})();`;

s = s.replace('</body>', function () { return '<script>' + PROBE + '<' + '/script>\n</body>'; });

const tmp = path.join(os.tmpdir(), 'wbqa_brand_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const args = ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'),
  '--window-size=1440,900', '--virtual-time-budget=15000',
  '--dump-dom', 'file:///' + file.replace(/\\/g, '/')];

const p = spawn(EDGE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '', err = '';
p.stdout.on('data', function (d) { dom += d.toString(); });
p.stderr.on('data', function (d) { err += d.toString(); });
const kill = setTimeout(function () { try { p.kill(); } catch (e) {} }, 240000);
p.on('error', function (e) { clearTimeout(kill); console.log('RUN_ERROR:' + (e.message || '')); });
p.on('close', function (code) {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT exit=' + code + ' len=' + dom.length + ' err=' + (err || '').slice(0, 300)); process.exit(1); }
  const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  let o; try { o = JSON.parse(txt); } catch (e) { console.log('PARSE_ERR ' + e.message + '\n' + txt.slice(0, 800)); process.exit(1); }
  let pass = 0, fail = 0;
  if (o.err) { console.log('  [FAIL] 探针抛错 -> ' + o.err); fail++; }
  (o.checks || []).forEach(function (c) {
    if (c.ok) { pass++; console.log('  [PASS] ' + c.n); }
    else { fail++; console.log('  [FAIL] ' + c.n + ' -> ' + JSON.stringify(c.got)); }
  });
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
});
