// v106 真渲染：数据结构迁移（v1 → v7：收藏「进度」自由文本 → 总项/完成项）
//
// 判定（8 条），退出码 0/1，进 tools/gate.mjs。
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
  var R={checks:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function ck(name,ok,note){R.checks.push([name,!!ok,note||''])}
  function num(v){return (v==null||v==='')?null:Number(v)}
  ready(function(){
    try{
      var api=window.__api, A=window.__qaApi2;
      var col=function(d){var c=d&&d.content&&d.content.collection;var a=Array.isArray(c)?c:((c&&c.items)||[]);return a[0]||{}};
      var doc1={version:1,content:{collection:[{id:'m1',name:'某本书',kind:'书',progress:'第 8 集 / 共 12 集'}]}};
      var n1=api.normalize(doc1), it1=col(n1);
      ck('① v1 +「第 8 集 / 共 12 集」→ v7、done 8 / total 12',
        n1.version===7&&num(it1.done)===8&&num(it1.total)===12,
        'v='+n1.version+' done='+it1.done+' total='+it1.total);

      var stash=null;
      try{stash=JSON.parse(localStorage.getItem('wb.data.pre-migrate')||'null')}catch(e){}
      var sIt=stash?(((stash.doc.content||{}).collection||[])[0]||{}):{};
      ck('⑦ 迁移前原文已留档（keys/进度文本都在）',
        !!stash&&stash.from===1&&stash.to===7&&stash.doc.version===1&&String(sIt.progress).indexOf('12')>0,
        stash?('bytes='+stash.bytes):'无快照');

      var rep1=A.migrateReport();
      var n1b=api.normalize(n1), it1b=col(n1b);
      ck('② 幂等：对 v7 再 normalize 数值不变、报告不被重跑',
        n1b.version===7&&num(it1b.done)===8&&num(it1b.total)===12&&A.migrateReport()===rep1,
        'v='+n1b.version);

      var n2=api.normalize({version:1,content:{collection:[{id:'m2',name:'B',progress:'8/12'}]}});
      var it2=col(n2);
      ck('③「8/12」也能解析', num(it2.done)===8&&num(it2.total)===12,'done='+it2.done+' total='+it2.total);

      var n3=api.normalize({version:1,content:{collection:[{id:'m3',name:'C',progress:'共 12 集'}]}});
      var it3=col(n3);
      ck('④「共 12 集」→ done 0 / total 12', num(it3.done)===0&&num(it3.total)===12,'done='+it3.done+' total='+it3.total);

      var n4=api.normalize({version:1,content:{collection:[{id:'m4',name:'D',progress:'看到第 8 集'}]}});
      var it4=col(n4), rep4=A.migrateReport(), step4=(rep4&&rep4.steps&&rep4.steps[0])||{};
      ck('⑤ 解析不了就不猜：不写 total/done，报告记 1 条无法解析',
        num(it4.total)===null&&num(it4.done)===null&&step4.unparsed===1,
        'done='+it4.done+' total='+it4.total+' unparsed='+step4.unparsed);

      var n5=api.normalize({version:4,content:{collection:[]}});
      ck('⑥ 更高版本不降级（v7 原样保留）', n5.version===7, 'v='+n5.version);

      var diag='';try{diag=A.setDiagHTML()||''}catch(e){diag=''}
      ck('⑧ 诊断页出「数据结构」',
        diag.indexOf('数据结构')>=0,
        diag.match(/数据结构[^<]{0,40}/)?diag.match(/数据结构[^<]{0,40}/)[0]:'无该行');

      // ⑨ v2→v3：作息遗留字段（档位/实际关机/主指标/券池）必须真被删掉
      var n6=api.normalize({version:2,habit:{defs:[{id:'h1',name:'A',isMain:'是',pool:'是'}],logs:[{id:'l1',habitId:'h1',date:'2026-01-01',grade:'绿',offAt:'23:00'}]}});
      var d6=n6.habit.defs[0],l6=n6.habit.logs[0];
      var rep6=A.migrateReport(),st6=((rep6&&rep6.steps)||[]).filter(function(x){return x.step===3})[0]||{};
      ck('⑨ v2→v7：档位/实际关机/主指标/券池被删，version=5',
        n6.version===7&&!('isMain' in d6)&&!('pool' in d6)&&!('grade' in l6)&&!('offAt' in l6)&&st6.changed===4,
        'v='+n6.version+' changed='+st6.changed);

      // ⑩ v1→v7 链：收藏进度与作息字段两条迁移都跑
      var n7=api.normalize({version:1,content:{collection:[{id:'m9',name:'链',progress:'3/9'}]},habit:{defs:[{id:'h2',isMain:'是'}],logs:[{id:'l2',habitId:'h2',grade:'黄'}]}});
      var steps7=((A.migrateReport()&&A.migrateReport().steps)||[]).map(function(x){return x.step}).join(',');
      ck('⑩ v1→v7 链：step 2/3/4/5/6/7 都执行',
        n7.version===7&&steps7==='2,3,4,5,6,7'&&num(n7.content.collection[0].done)===3,
        'v='+n7.version+' steps='+steps7);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v106';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv106_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=20000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__v106">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, note] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (note ? '  → ' + note : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
