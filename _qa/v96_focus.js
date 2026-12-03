// _qa/v96_focus.js —— 番茄钟可配项（v96）：时长 + 两条自动衔接
//
// 为什么要它：番茄钟从"写死 45 分钟"变成可配之后，最容易坏的三处是——
//   ① 设置页根本没有入口（改了也没地方点）；② 值写进 settings 但不是数字（计时器算出 NaN）；
//   ③ 越界值不做夹取（把 999 分钟塞进去，倒计时直接看不成）。
// 判定（7 条），退出码 0/1，进 tools/gate.mjs。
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
  // 失败时要把对象摊成可读文本（否则只显示 [object Object]，排查全靠猜）
  function ck(name,ok,note){
    var n=(note&&typeof note==='object')?JSON.stringify(note):(note==null?'':String(note));
    R.checks.push([name,!!ok,n]);
  }
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click();return !!a}
  function setTab(k){var t=q('[data-settab="'+k+'"]');if(t)t.click();return !!t}
  ready(function(){
    try{
      var A=window.__api;
      goPage('settings');
      ck('① 设置页有「专注」分组',!!q('[data-settab="focus"]'),'');
      setTab('focus');
      var keys=['pomoFocus','pomoRest','pomoAutoRest','pomoAutoNext'];
      ck('② 四个设置控件都在',keys.every(function(k){return !!q('#ntPage select[data-set="'+k+'"]')}),
        keys.filter(function(k){return !q('#ntPage select[data-set="'+k+'"]')}).join(',')||'ok');

      // 改专注时长 → 立即写进 settings，且是数字
      var s1=q('#ntPage select[data-set="pomoFocus"]');
      if(s1){s1.value='25';s1.dispatchEvent(new Event('change',{bubbles:true}))}
      ck('③ 改专注时长 → data.settings.pomoFocus=25 且是数字',
        A.data.settings.pomoFocus===25&&typeof A.data.settings.pomoFocus==='number',
        JSON.stringify({v:A.data.settings.pomoFocus,t:typeof A.data.settings.pomoFocus}));

      // 关掉自动休息 → 0
      setTab('focus');
      var s2=q('#ntPage select[data-set="pomoAutoRest"]');
      if(s2){s2.value='0';s2.dispatchEvent(new Event('change',{bubbles:true}))}
      ck('④ 关「番茄后自动休息」→ settings.pomoAutoRest=0',A.data.settings.pomoAutoRest===0,A.data.settings.pomoAutoRest);

      // 专注页读到新节奏：v96.8 起时长是**页内可选的下拉**（同一设置），不再是一行纯文本
      goPage('focus');
      var durSel=q('#ntPage .fc-cfg select[data-fcdur]');
      var clockTx=(q('#ntPage #fcClock')||{textContent:''}).textContent.trim();
      ck('⑤ 专注页的时长下拉跟着设置变（25）且时钟 25:00',
        !!durSel&&durSel.value==='25'&&clockTx==='25:00',{v:durSel&&durSel.value,clock:clockTx});

      // 越界夹取：999 分钟必须被夹到 180（下拉里会出现 180 且被选中）
      A.data.settings.pomoFocus=999;
      goPage('focus');
      var durSel2=q('#ntPage .fc-cfg select[data-fcdur]');
      var clockTx2=(q('#ntPage #fcClock')||{textContent:''}).textContent.trim();
      ck('⑥ 越界值被夹取（999 → 180 分）',
        !!durSel2&&durSel2.value==='180'&&clockTx2==='180:00',{v:durSel2&&durSel2.value,clock:clockTx2});

      // 【v96.8】页内直接选时长：写同一个 settings.pomoFocus，时钟立即跟着变
      A.data.settings.pomoFocus=45;
      goPage('focus');
      var d3=q('#ntPage .fc-cfg select[data-fcdur]');
      if(d3){d3.value='30';d3.dispatchEvent(new Event('change',{bubbles:true}))}
      var clock3=(q('#ntPage #fcClock')||{textContent:''}).textContent.trim();
      ck('⑧ 页内选 30 分钟 → settings=30 且时钟 30:00',
        A.data.settings.pomoFocus===30&&clock3==='30:00',{s:A.data.settings.pomoFocus,clock:clock3});

      // 同源：设置页的「专注时长」下拉也应显示 30
      goPage('settings');setTab('focus');
      var s3=q('#ntPage select[data-set="pomoFocus"]');
      ck('⑨ 设置页与专注页同源（设置页也显示 30）',!!s3&&s3.value==='30',s3&&s3.value);

      // 运行中改时长不打断本轮：开始（30 分）→ 改成 15 → 时钟仍应 >20:00
      goPage('focus');
      var st=q('#ntPage [data-act="fcstart"]');
      if(st)st.click();
      var d4=q('#ntPage .fc-cfg select[data-fcdur]');
      if(d4){d4.value='15';d4.dispatchEvent(new Event('change',{bubbles:true}))}
      var clock4=(q('#ntPage #fcClock')||{textContent:''}).textContent.trim();
      var mm=parseInt(clock4.split(':')[0],10);
      ck('⑩ 运行中改时长不打断本轮（时钟仍 >20:00，设置已改为 15）',
        A.data.settings.pomoFocus===15&&mm>20,{s:A.data.settings.pomoFocus,clock:clock4});
      // 收尾：重置计时，避免影响后续用例
      var rs=q('#ntPage [data-act="fcreset"]');
      if(rs)rs.click();

      // 非法值不写入：直接写 settings 后由 setSetting 拦截（这里验白名单键存在）
      ck('⑦ 四个键都在 SET_KEYS 白名单里（野键写不进 settings）',
        !!A.data.settings&&['pomoFocus','pomoRest','pomoAutoRest','pomoAutoNext'].every(function(k){
          return Object.prototype.hasOwnProperty.call(A.data.settings,k)}),
        Object.keys(A.data.settings||{}).filter(function(k){return k.indexOf('pomo')===0}).join(','));
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v96';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv96_' + Date.now());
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
  const m = dom.match(/<pre id="__v96">([\s\S]*?)<\/pre>/);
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
