// _qa/p0_guard.js —— P0-A 加载守卫：坏数据不许被示例数据顶替，也不许被写回覆盖
//
// 为什么要有它：旧链路是
//   写坏（配额/断电）→ loadLocal 返回 null → boot 的「空就 seed」用示例数据顶替 →
//   500ms 后 scheduleSave 把示例数据写回同一个键 → 用户全部记录只剩一份坏副本。
//   这条链路**没有报错、界面一切正常**，是唯一能一次性抹掉全部数据的一类 bug。
//
// 判定（7 条）：
//   ① 半截 JSON：loadLocalStrict 必须 ok:false，且槽内容逐字节不变（守卫只读）
//   ② A 槽坏 / B 槽好：slotRead 必须回落 B
//   ③ 两槽都坏：ok:false 且两个槽都记为 parse
//   ④ 正常写：回读校验通过才翻指针；第二次写必须翻到另一槽
//   ⑤ 老键迁移：无指针 + 老键合法 → 搬进槽并翻指针，老键保留
//   ⑥ 恢复态：进恢复态后 1.2s 内槽内容零变化（不 seed、不写盘），损坏原文被隔离 1 份
//   ⑦ 接线：产物里 boot 的早退分支必须存在（静态断言，防"守卫被改回去却没人发现"）
//
// 退出码：0 通过 / 1 失败。进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');

const PROBE = `
(function(){
  var R={scenarios:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api&&window.__qaApi2){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  var K={A:'wb_xiren_data_A',B:'wb_xiren_data_B',P:'wb_xiren_ptr_v1',L:'wb_xiren_data_v1'};
  function g(k){try{return localStorage.getItem(k)}catch(e){return null}}
  function s(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function d(k){try{localStorage.removeItem(k)}catch(e){}}
  // 只快照「数据槽」四键：损坏隔离键会因 startRecovery 增加，不能进比较
  function snapSlots(){return {A:g(K.A),B:g(K.B),P:g(K.P),L:g(K.L)}}
  function sameSlots(a,b){
    return a.A===b.A&&a.B===b.B&&a.P===b.P&&a.L===b.L;
  }
  function put(ptr,a,b){s(K.P,ptr);if(a==null)d(K.A);else s(K.A,a);if(b==null)d(K.B);else s(K.B,b)}
  ready(function(){
    var Q=window.__qaApi2;
    try{
      // ① 半截 JSON：读数失败 + 槽内容零变化
      put('A','{"version":87,"dev":{','');
      d(K.L);
      var b1=snapSlots();
      var r1=Q.loadLocalStrict();
      R.scenarios.push({id:'①半截JSON',ok:!r1.ok,kept:sameSlots(b1,snapSlots()),
        note:'ok='+r1.ok+' raw='+((r1.raw||'').length)+'字符'});

      // ② A 坏 / B 好：回落 B
      put('A','{"broken":','{"version":87,"ok":1}');
      var r2=Q.slotRead();
      R.scenarios.push({id:'②A坏B好',ok:!!(r2.ok&&r2.slot==='B'),note:'读到槽 '+r2.slot});

      // ③ 两槽都坏
      put('B','{oops2','{oops1');
      var r3=Q.slotRead();
      var bothParse=(r3.errs||[]).filter(function(x){return x.why==='parse'}).length===2;
      R.scenarios.push({id:'③两槽都坏',ok:!!(!r3.ok&&bothParse),note:'errs='+(r3.errs||[]).length});

      // ④ 正常写：回读校验 + 翻指针 + 第二次写必须换槽
      d(K.A);d(K.B);d(K.P);d(K.L);
      var payload='{"version":87,"x":"'+new Array(2000).join('a')+'"}';
      var w1=Q.slotWrite(payload);
      var cur1=Q.slotCur();
      var back1=Q.slotRead();
      var w2=Q.slotWrite('{"version":87,"y":1}');
      var cur2=Q.slotCur();
      R.scenarios.push({id:'④写与指针',
        ok:!!(w1.ok&&back1.ok&&back1.raw===payload&&cur1===w1.slot&&w2.ok&&w2.slot!==w1.slot&&cur2===w2.slot),
        note:'槽 '+w1.slot+'→'+w2.slot+' 指针 '+cur1+'→'+cur2+' w1ok='+w1.ok+' back='+back1.ok+' 长度='+((back1.raw||'').length)+'/'+payload.length});

      // ⑤ 老键迁移：搬进槽、翻指针、老键保留
      d(K.A);d(K.B);d(K.P);
      s(K.L,'{"version":87,"migrated":true}');
      var r5=Q.loadLocalStrict();
      R.scenarios.push({id:'⑤老键迁移',
        ok:!!(r5.ok&&(r5.slot==='A'||r5.slot==='B')&&r5.data&&r5.data.migrated===true&&g(K.L)!==null),
        note:'slot='+r5.slot});

      // ⑥ 恢复态：等 0.7s 让启动时可能排队的保存先落地，再进恢复态看 1.2s
      setTimeout(function(){
        put('A','{"half":  ','');
        d(K.L);
        var b6=snapSlots();
        var cBefore=Q.corruptKeys().length;
        var ld=Q.loadLocalStrict();
        var ret=Q.startRecovery(ld);
        var root=document.querySelector('#recoverRoot');
        setTimeout(function(){
          var kept=sameSlots(b6,snapSlots());
          var cAfter=Q.corruptKeys().length;
          R.scenarios.push({id:'⑥恢复态不写盘',
            ok:!!(!ld.ok&&ret===false&&root&&document.body.contains(root)&&kept&&(cAfter-cBefore)===1),
            note:'overlay='+!!root+' 槽未变='+kept+' 隔离+'+(cAfter-cBefore)});
          try{Q.recoverHide()}catch(e){}
          R.hidden=!document.querySelector('#recoverRoot');
          finish();
        },1200);
      },700);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message);finish()}
  });
  function finish(){
    var pre=document.createElement('pre');pre.id='__p0';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  }
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp0_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

// ⑦ 静态接线：早退分支必须还在（防止有人把守卫改回「空就 seed」）
const wired = /if\(!ld\.ok\)\{startRecovery\(ld\);return\}/.test(html);

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p0">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }

  const checks = r.scenarios.map((x) => [x.id, !!x.ok, x.note || '']);
  checks.push(['⑦ boot 早退分支仍在（静态）', wired, wired ? '' : '产物里找不到 if(!ld.ok){startRecovery(ld);return}']);

  let bad = 0;
  for (const [name, ok, extra] of checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + extra : ''));
  }
  console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
