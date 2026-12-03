// _qa/v91_groupbar.js —— 「分组」下拉只在真会分组的视图里出现（v91）
//
// 为什么要有它：分组过去对所有有 ds 的视图都出现，但只有三处渲染器真的消费 vc.groupBy
//   （table 的表内分组头行 / board 的分列依据 / 作息表先分桶）。
//   画廊、日历、时间线里那个下拉**选了什么都不会发生** —— 和 v77 当年把「列」限制在表格、
//   v90 按类型开「字段」是同一条理由：死控件比没有控件更糟。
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
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click();return !!a}
  function goView(k){var t=q('[data-vtab="'+k+'"]');if(t)t.click();return !!t}
  function grp(){return q('.vcfg select[data-vcfg="groupBy"]')}
  function srt(){return q('.vcfg select[data-vcfg="sortBy"]')}
  ready(function(){
    try{
      var A=window.__api;
      goPage('action');

      goView('act_tbl');
      ck('① 表格：分组 + 排序都在',!!grp()&&!!srt(),'grp='+!!grp()+' srt='+!!srt());

      // 表格的分组是真生效的：选「状态」后应出现表内分组头行
      var g=grp(),groupedOk=false;
      if(g){
        g.value='status';g.dispatchEvent(new Event('change',{bubbles:true}));
        groupedOk=qa('.nt-grouprow').length>0;
      }
      ck('② 表格选了分组后真的出现分组头行',groupedOk,'grouprow='+qa('.nt-grouprow').length);
      // 复位
      var g2=grp();if(g2){g2.value='off';g2.dispatchEvent(new Event('change',{bubbles:true}))}
      ck('③ 选回「不分组」后分组头行消失',qa('.nt-grouprow').length===0,'grouprow='+qa('.nt-grouprow').length);

      goView('act_brd');
      ck('④ 看板：分组在（它决定分列依据）',!!grp()&&!!srt(),'grp='+!!grp()+' srt='+!!srt());

      goView('act_gal');
      ck('⑤ 画廊：有分组，排序仍在',!!grp()&&!!srt(),'grp='+!!grp()+' srt='+!!srt());

      // 【v93】日历/时间线视图已全站删除 → 改用仪表盘上的聚合型视图（dueTask/weekAction：
      //   有 ds 但渲染器不消费 groupBy）验证「不出现分组下拉、排序仍在」
      goPage('home');goView('taskdue');
      ck('⑥ 聚合型视图（今日到期任务）：没有分组，排序仍在',!grp()&&!!srt(),'grp='+!!grp()+' srt='+!!srt());

      goView('weekact');
      ck('⑦ 聚合型视图（本周行动）：没有分组，排序仍在',!grp()&&!!srt(),'grp='+!!grp()+' srt='+!!srt());

      // 【v97】作息页已删除 → 第三类真消费者改用「任务看板」（GROUP_CFG_TYPES 里的 board）
      goPage('task');goView('tsk_brd');
      ck('⑧ 任务看板：分组保留（第三类真消费者，没被误伤）',!!grp(),'grp='+!!grp());
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v91';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv91_' + Date.now());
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
  const m = dom.match(/<pre id="__v91">([\s\S]*?)<\/pre>/);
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
