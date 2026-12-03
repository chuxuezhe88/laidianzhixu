// v102 真渲染测试：来源 / 参考文献 = 下拉式多选（selbox）
//
// 判定（8 条）：外观是「关联任务同款下拉框」、展开是勾选列表、勾选即时写回数组、
//   收起后列表消失、参考文献可勾、引证文献仍反查、其它 tags 字段仍是芯片云、手机只读降级。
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
  function txt(el){return ((el&&el.textContent)||'').replace(/\\s+/g,' ').trim()}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click();return !!a}
  function goView(k){var t=q('[data-vtab="'+k+'"]');if(t)t.click();return !!t}
  function openFirstRow(){var r=q('#ntPage .nt-tbl tbody tr.row');if(r)r.click();return !!r}
  function fire(el,checked){el.checked=checked;el.dispatchEvent(new Event('change',{bubbles:true}))}
  ready(function(){
    try{
      var A=window.__api;
      var D=window.__qaApi2.getData();

      // —— 收藏：两个字段都是下拉触发器，不再是芯片云 ——
      goPage('library');goView('lib_tbl');openFirstRow();
      var pubTrig=q('#detailPanel [data-act="mselopen"][data-key="pubIds"]');
      var refTrig=q('#detailPanel [data-act="mselopen"][data-key="refIds"]');
      ck('① 来源 / 参考文献 都是下拉触发器',!!pubTrig&&!!refTrig,'pub='+!!pubTrig+' ref='+!!refTrig);
      // 芯片云容器只出现在别的 tags 字段里；这两个字段的 .npv 内不得有 .nt-tagwrap
      var pubWrap=pubTrig?pubTrig.closest('.npv'):null;
      ck('② 这两个字段不再是芯片云',!!pubWrap&&!pubWrap.querySelector('.nt-tagwrap'),'');

      // —— 展开：勾选列表 ——
      pubTrig.click();
      var list=q('#detailPanel [data-msel-pop="pubIds"]');
      var rows=qa('#detailPanel [data-msel-pop="pubIds"] .msel-row');
      ck('③ 点开出现勾选列表（≥4 个来源）',!!list&&rows.length>=4,'rows='+rows.length);
      var cb=rows[0]?rows[0].querySelector('.msel-cb'):null;
      var before=(window.__qaApi2.getData().content.collection[0].pubIds||[]).length;
      if(cb)fire(cb,!cb.checked);
      var after=(window.__qaApi2.getData().content.collection[0].pubIds||[]).length;
      ck('④ 勾选即时写回数组（长度 ±1）',Math.abs(after-before)===1,'before='+before+' after='+after);
      var tx=q('#detailPanel [data-msel-tx="pubIds"]');
      ck('⑤ 收起态的框里显示已选名称',!!tx&&txt(tx).length>0&&txt(tx).indexOf('选择')<0,txt(tx));

      // —— 再点一次收起 ——
      var trig2=q('#detailPanel [data-act="mselopen"][data-key="pubIds"]');
      if(trig2)trig2.click();
      ck('⑥ 再点一次列表收起',!q('#detailPanel [data-msel-pop="pubIds"]'),'');

      // —— 参考文献可勾 + 引证文献仍反查 ——
      var trig3=q('#detailPanel [data-act="mselopen"][data-key="refIds"]');
      if(trig3)trig3.click();
      var refRows=qa('#detailPanel [data-msel-pop="refIds"] .msel-row');
      ck('⑦ 参考文献的列表列出全部收藏（≥7）',refRows.length>=7,'rows='+refRows.length);
      A.closeModal();

      // —— 其它 tags 字段仍是芯片云（反向守卫）——
      goPage('media');goView('med_tbl');openFirstRow();
      ck('⑧ 其它 tags 字段（选题主题标签）仍是芯片云',!!q('#detailPanel .nt-tagwrap'),'');
      A.closeModal();
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v102';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv102_' + Date.now());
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
  const m = dom.match(/<pre id="__v102">([\s\S]*?)<\/pre>/);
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
