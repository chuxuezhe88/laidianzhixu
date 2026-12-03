// _qa/v90_cols.js —— 看板 / 画廊的「字段」配置（v90）
//
// 为什么要它：v77 起「列」只长在表格上（日历/看板/画廊没有列的概念，点了也不会发生什么）。
//   v90 把同一套 VIEWCFG.cols 接到看板与画廊的卡片上：勾选哪些字段、按什么顺序显示。
//   这条测试守四件事，任何一件塌了都说明"扩展"其实是假的：
//     ① 卡片视图出现的是「字段」按钮，表格仍是「列」
//     ② 勾选后卡片真的按配置渲染（title 里带字段名，可与默认 meta 区分）
//     ③ 配置按视图隔离：看板配了不影响画廊，画廊也不影响表格
//     ④ 卡片视图能「恢复默认字段」，日历没有这个入口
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
  function ck(name,ok,note){R.checks.push([name,!!ok,note||''])}
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function goView(k){var t=q('[data-vtab="'+k+'"]');if(t)t.click();return !!t}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click();return !!a}
  function colBtn(){return q('.vcfg [data-act="vccols"]')}
  function panel(){return q('[data-vcols-panel]')}
  function tickOnline(key){
    // 配置面板是浮层：先确保它开着
    if(!panel()){var b=colBtn();if(b)b.click()}
    var cb=q('[data-vcols-panel] input[data-colkey="'+key+'"]');
    if(!cb)return false;
    if(!cb.checked){cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}))}
    return true;
  }
  function configuredPills(root,label){
    return qa(root+' .pill[title]').filter(function(e){return (e.getAttribute('title')||'').indexOf(label+'：')===0});
  }
  ready(function(){
    try{
      var A=window.__api;
      var nav=q('#ntTree a.nav-link[data-page="action"]');if(nav)nav.click();

      // ---------- 看板 ----------
      ck('① 进到行动页看板视图',goView('act_brd')&&q('.nt-board'),'');
      var b1=colBtn();
      ck('② 看板有「字段」按钮（不是「列」）',!!b1&&b1.textContent.trim()==='字段',b1?b1.textContent.trim():'无按钮');
      if(b1)b1.click();
      var pn=panel();
      ck('③ 面板提示是卡片口径',!!pn&&/卡片/.test(pn.textContent),pn?pn.textContent.slice(0,24):'无面板');

      // 样例行动只有 status 有值：看板把分列依据（status）从候选里剔掉了，所以挑一个必然为空的
      //   dueDate 来验证「配置优先」——配了之后默认 meta 必须让位（哪怕是空），不能偷偷回落。
      var cmBefore=(q('.nt-board .nt-card .cm')||{textContent:''}).textContent.trim();
      var okTick=tickOnline('dueDate');
      var cmAfter=(q('.nt-board .nt-card .cm')||{textContent:''}).textContent.trim();
      ck('④ 勾选「截止日」后看板改走配置渲染（默认 meta 让位）',
        okTick&&cmBefore.length>0&&cmAfter.length===0,'before="'+cmBefore+'" after="'+cmAfter+'"');

      // 关掉面板：配置应留在 ui.vcfg 里
      var b2=colBtn();if(b2)b2.click();
      ck('⑤ 收起面板后配置仍在（不是一次性内存态）',
        (q('.nt-board .nt-card .cm')||{textContent:''}).textContent.trim()===''&&
        /dueDate/.test(JSON.stringify((window.__api.ui.vcfg||{})['act_brd']||{})),'');

      // ---------- 画廊（与看板隔离）----------
      ck('⑥ 进到画廊视图',goView('act_gal')&&!!q('.nt-gl'),'');
      // status 在画廊不分组，有值可验；默认 meta 的 pill **没有 title**，配置渲染的一定带 title
      var galBefore=qa('.nt-gl .gl-card .gl-m .pill[title]').length;
      ck('⑦ 看板的配置没有串到画廊（画廊仍是默认 meta）',galBefore===0,'title pill='+galBefore);
      var b3=colBtn();
      ck('⑧ 画廊也有「字段」按钮',!!b3&&b3.textContent.trim()==='字段',b3?b3.textContent.trim():'无');
      var okTick2=tickOnline('status');
      var galStatus=q('.nt-gl .gl-card .gl-m .pill[title^="状态"]');
      ck('⑨ 画廊勾选「状态」后卡片出现带字段名的 pill',okTick2&&!!galStatus,
        galStatus?galStatus.textContent:'无 pill');

      // ---------- 恢复默认 ----------
      if(!panel()){var b4=colBtn();if(b4)b4.click()}
      var clr=q('[data-act="vccolsclr"]');
      if(clr)clr.click();
      ck('⑩ 「恢复默认字段」清掉自定义、默认 meta 回来',
        !!clr&&qa('.nt-gl .gl-card .gl-m .pill[title]').length===0&&
        (q('.nt-gl .gl-card .gl-m')||{textContent:''}).textContent.trim().length>0,
        clr?'':'没有恢复默认按钮');

      // ---------- 日历 / 表格：不该有的别多 ----------
      // 【v93】日历视图已全站删除，这里改验「视图标签里真的没有了」
      ck('⑪ 日历/时间线视图已删除（v93）',
        !q('[data-vtab="act_cal"]')&&!q('[data-vtab="act_tl"]'),
        'cal='+!!q('[data-vtab="act_cal"]')+' tl='+!!q('[data-vtab="act_tl"]'));
      goView('act_tbl');
      var bt=colBtn();
      ck('⑫ 表格按钮也叫「字段」且列数 = 12（8 列 + 名称/勾选/倒计时/操作）',
        !!bt&&bt.textContent.trim()==='字段'&&qa('.nt-tbl thead th').length===12,
        'th='+qa('.nt-tbl thead th').length);

      // ---------- v95：仪表盘三张列表视图也吃这套配置 ----------
      goPage('home');goView('acttoday');
      var b5=colBtn();
      ck('⑬ 仪表盘「今日行动」有「字段」按钮',!!b5&&b5.textContent.trim()==='字段',b5?b5.textContent.trim():'无按钮');
      var rowBefore=(q('#ntPage .nt-li')||{textContent:''}).textContent.trim();
      var ok5=tickOnline('dueDate');
      var rowAfter=(q('#ntPage .nt-li')||{textContent:''}).textContent.trim();
      ck('⑭ 勾选字段后默认四件套让位（配置生效）',
        ok5&&rowBefore.length>0&&rowAfter.indexOf('登录接口联调')<0,
        (rowBefore.slice(0,16)+' → '+rowAfter.slice(0,16)));
      var clr2=q('[data-act="vccolsclr"]');
      if(clr2)clr2.click();
      ck('⑮ 「恢复默认字段」后默认 pill 回来',
        (q('#ntPage .nt-li')||{textContent:''}).textContent.indexOf('登录接口联调')>=0,'');
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v90';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv90_' + Date.now());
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
  const m = dom.match(/<pre id="__v90">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, note] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (note ? '  → ' + note : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
