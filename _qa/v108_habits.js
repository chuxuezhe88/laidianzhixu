// v108 真渲染：习惯（打卡画廊化 / 打卡视图迁入 / 档位与作息字段清除）
//
// 判定（10 条），退出码 0/1，进 tools/gate.mjs。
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
  function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click()}
  function goView(id,key){window.__api.ui.tab[id]=key;window.__api.refreshAll()}
  function vtabLabels(){return qa('#ntPage [data-vtab]').map(txt)}
  ready(function(){
    var api=window.__api,A=window.__qaApi2;
    try{
      // v132.2：首页只做执行台；打卡矩阵/画廊回习惯模块
      goPage('home');
      ck('① 首页只渲染执行台',!!q('#ntPage .home')&&!q('#ntPage [data-vtab]'),'');
      ck('② 首页提供完整行动/任务/打卡入口',qa('#ntPage .home-link').length===3,'');
      ck('③ 首页不再渲染今日打卡矩阵/画廊',!q('#ntPage .nt-gl')&&!q('#ntPage .nt-tbl'),'');

      goPage('action');goView('action','act_tbl');
      var av=vtabLabels();
      ck('④ 行动页不再有「打卡」视图（恰 3 个）',
        av.length===3&&av.indexOf('打卡')<0,av.join('|'));

      goPage('habit');goView('habit','hab_tbl');
      var hv=vtabLabels();
      ck('⑤ 习惯页有「清单/表格/画廊」3 个视图',hv.length===3&&hv.join('|')==='习惯|表格|画廊',hv.join('|'));

      var log=api.data.habit.logs[0];
      api.ui.detail=null;api.ui.modal={type:'record',ds:'habitlog',id:log.id};api.refreshAll();
      var mt=txt(q('#modalRoot'));
      ck('⑦ 打卡编辑器无「档位 / 实际关机」字段',
        !q('#modalRoot [data-pf="grade"]')&&!q('#modalRoot [data-pf="offAt"]')&&mt.indexOf('实际关机')<0&&mt.indexOf('档位')<0,
        mt.slice(0,40));
      api.closeModal();

      var hb=api.data.habit.defs[0];
      api.ui.detail=null;api.ui.modal={type:'record',ds:'habit',id:hb.id};api.refreshAll();
      var ht=txt(q('#modalRoot'));
      ck('⑧ 习惯编辑器无「主指标 / 参与券池」字段',
        !q('#modalRoot [data-pf="isMain"]')&&!q('#modalRoot [data-pf="pool"]')&&ht.indexOf('主指标')<0&&ht.indexOf('券池')<0,
        ht.slice(0,40));
      api.closeModal();

      goPage('settings');api.ui.setTab='datetime';api.refreshAll();
      var st=txt(q('#ntPage'));
      ck('⑨ 设置→日期与时间不再提「作息」',st.indexOf('作息')<0,'');

      var alias=q('#ntTree .nav-link[data-page="checkin"]');
      var okAlias=!!alias&&alias.getAttribute('data-alias')==='habit';
      if(alias)alias.click();
      ck('⑩ 深链 checkin 落到习惯页',okAlias&&api.ui.page==='habit','page='+api.ui.page);

    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v108';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv108_' + Date.now());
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
const chunks = [];
p.stdout.on('data', (x) => chunks.push(Buffer.from(x)));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const dom = Buffer.concat(chunks).toString('utf8');
  const m = dom.match(/<pre id="__v108">([\s\S]*?)<\/pre>/);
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
