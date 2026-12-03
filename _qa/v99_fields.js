// _qa/v99_fields.js —— 图书馆进度拆分 / 参考文献↔引证文献 / 笔记字段改造 / 来源库页面（v99）
//
// 为什么要有它：这一批全是「字段语义」改动，静态断言只能证明源码里写着什么，
//   证明不了「打开编辑卡第一行真的是笔记类型」「引证文献真的反查出来了」。
//   所以这里用真渲染：开表 → 开编辑卡 → 读 DOM。
//
// 判定（9 条），退出码 0/1，进 tools/gate.mjs。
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
  // 编辑卡里按字段名找行：nprow 的标签与控件同在一个 .nprow 里
  function fieldRow(key){
    return qa('#detailPanel .nprow').filter(function(r){return r.querySelector('[data-pf="'+key+'"]')})[0]||null;
  }
  // tags / calc 行没有 data-pf（分节渲染），按 .npk 的标签文本定位
  function rowByLabel(lab){
    return qa('#detailPanel .nprow').filter(function(r){
      var k=r.querySelector('.npk');return k&&txt(k)===lab;
    })[0]||null;
  }
  function fieldLabel(key){
    var r=fieldRow(key);if(!r)return '';
    var lab=r.querySelector('.npk,.nprow-k,.np-label');
    return lab?txt(lab):txt(r).slice(0,20);
  }
  ready(function(){
    try{
      var A=window.__api;

      // —— 图书馆：进度拆分 + 进度条列 ——
      goPage('library');goView('lib_tbl');
      var ths=qa('#ntPage .nt-tbl th').map(txt);
      ck('① 图书馆表头有 总项/完成项/进度',ths.indexOf('总项')>=0&&ths.indexOf('完成项')>=0&&ths.indexOf('进度')>=0,ths.join('|'));
      var bars=qa('#ntPage .nt-tbl .nt-bar');
      ck('② 进度条列渲染出 .nt-bar',bars.length>0,'bars='+bars.length);
      var cells=qa('#ntPage .nt-tbl tbody tr.row').map(txt);
      ck('③ 有一行显示 8 / 12',cells.some(function(c){return /8\\s*\\/\\s*12/.test(c)}),'');

      // —— 收藏编辑卡：total/done + 参考文献 + 引证文献 ——
      var cl=A.data.content.collection;
      var deep=cl.filter(function(r){return r.name==='深度工作'})[0];
      var cards=cl.filter(function(r){return r.name==='卡片笔记写作法'})[0];
      A.openRecord('collection',cards.id);
      ck('④ 收藏编辑卡有 总项/完成项 两个数字输入',
        !!(fieldRow('total')&&fieldRow('done')&&fieldRow('total').querySelector('input')&&fieldRow('done').querySelector('input')),
        'total='+!!fieldRow('total')+' done='+!!fieldRow('done'));
      ck('⑤ 收藏编辑卡有「参考文献」「引证文献」两行',!!rowByLabel('参考文献')&&!!rowByLabel('引证文献'),
        'ref='+!!rowByLabel('参考文献')+' cited='+!!rowByLabel('引证文献'));
      A.closeModal();

      // —— 引证文献是反查（深度工作 ← 卡片笔记写作法）——
      A.openRecord('collection',deep.id);
      var cr=rowByLabel('引证文献');
      ck('⑥ 深度工作的「引证文献」显示 卡片笔记写作法',!!cr&&txt(cr).indexOf('卡片笔记写作法')>=0,txt(cr).slice(0,40));
      A.closeModal();

      // —— 笔记：类型第一行 / 三个关联单选 / 关联图书馆 ——
      var nt=A.data.content.notes[0];
      A.openRecord('note',nt.id);
      var rows=qa('#detailPanel .nprow');
      var firstWritable=rows.filter(function(r){return r.querySelector('[data-pf]')&&!r.classList.contains('nprow-title')})[0];
      var fk=firstWritable&&firstWritable.querySelector('[data-pf]');
      ck('⑦ 笔记编辑卡第一行是笔记类型（kind）',!!fk&&fk.getAttribute('data-pf')==='kind',fk?fk.getAttribute('data-pf'):'none');
      var selOk=['topicIds','collectionId','ideaIds','qaIds'].every(function(k){
        var el=q('#detailPanel [data-pf="'+k+'"]');
        return !!el&&el.tagName==='SELECT';
      });
      ck('⑧ 笔记的主题/关联图书馆/选题/AI问答 都是下拉单选',selOk,'');
      var colSel=q('#detailPanel [data-pf="collectionId"]');
      ck('⑨ 关联图书馆的下拉里能选到收藏',!!colSel&&txt(colSel).indexOf('卡片笔记写作法')>=0,'');
      A.closeModal();

      // —— 来源库页面 ——
      var okPage=goPage('source');
      var rowsN=qa('#ntPage .nt-tbl tbody tr.row').length;
      ck('⑩ 来源页存在且有 4 条示例来源',okPage&&rowsN>=4,'rows='+rowsN);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v99';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv99_' + Date.now());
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
  const m = dom.match(/<pre id="__v99">([\s\S]*?)<\/pre>/);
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
