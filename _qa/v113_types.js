// v113 类型池集中管理：设置页「类型选项」三池 + 工具栏入口移除（9 条）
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
  function setTab(k){var n=q('#ntPage [data-settab="'+k+'"]');if(n)n.click()}
  ready(function(){
    var A=window.__api;
    try{
      // ① 三页工具栏不再有「类型」入口
      var noBtn=true,seen=[];
      ['level','library','qa'].forEach(function(pg){
        goPage(pg);
        var n=qa('#ntPage [data-act="kindpool"]').length;
        seen.push(pg+':'+n);
        if(n)noBtn=false;
      });
      ck('① 关卡/图书馆/AI问答工具栏均无「类型」入口',noBtn,seen.join(' '));

      // ② 设置 → 类型选项：三节齐全
      goPage('settings');setTab('types');
      var titles=qa('#ntPage .sec-card h3').map(txt);
      ck('② 设置页有「类型选项」两节（共用/收藏）',
        titles.indexOf('类型选项')>=0&&titles.indexOf('类型（关卡 / 任务 / 行动）')>=0&&
        titles.indexOf('收藏类型')>=0&&titles.indexOf('AI 模型')<0,titles.join('|'));

      // ③ 共用池新增「副业」
      var box=q('#ntPage [data-kindadd="level|kind"]');
      if(box){box.value='副业';q('#ntPage [data-act="kindadd"][data-scope="level|kind"]').click()}
      var lv=A.data.settings.levelKinds;
      ck('③ 共用池新增「副业」写入 levelKinds 且出现在 DOM',
        lv.indexOf('副业')>=0&&txt(q('#ntPage')).indexOf('副业')>=0,lv.join(','));

      // ④ 收藏类型新增「播客」
      var b2=q('#ntPage [data-kindadd="collection|kind"]');
      if(b2){b2.value='播客';q('#ntPage [data-act="kindadd"][data-scope="collection|kind"]').click()}
      ck('④ 收藏类型新增「播客」',A.data.settings.collectKinds.indexOf('播客')>=0,A.data.settings.collectKinds.join(','));

      // ⑤ AI 模型已独立为内容模块
      goPage('aimodel');
      ck('⑤ AI模型成为独立内容模块',!!q('#ntTree a.nav-link[data-page="aimodel"]')&&A.data.content.models.length>0&&txt(q('#ntPage')).indexOf('模型')>=0,'models='+A.data.content.models.length);

      // ⑥ 共享生效：任务弹窗的类型下拉含「副业」
      A.ui.detail=null;A.ui.modal={type:'record',ds:'task',id:A.data.dev.tasks[0].id};A.refreshAll();
      var opt=qa('#modalRoot select[data-pf="kind"] option').map(function(o){return o.value});
      var has='';try{has=A.kindOptsOf?A.kindOptsOf('task','kind').join(','):opt.join(',')}catch(e){has=opt.join(',')}
      ck('⑥ 任务弹窗类型下拉读取共用池，含「副业」',has.indexOf('副业')>=0,has);
      A.closeModal();

      // ⑦ 删除无人使用的新类型成功（confirm 置真）
      window.confirm=function(){return true};
      goPage('settings');setTab('types');
      var del=q('#ntPage [data-act="kinddel"][data-scope="level|kind"][data-v="副业"]');
      if(del)del.click();
      ck('⑦ 删除无人使用的「副业」成功',A.data.settings.levelKinds.indexOf('副业')<0,A.data.settings.levelKinds.join(','));

      // ⑧ 删除被引用类型被阻断：给关卡挂上「科研」
      A.data.level.items[0].kind='科研';A.refreshAll();
      var del2=q('#ntPage [data-act="kinddel"][data-scope="level|kind"][data-v="科研"]');
      if(del2)del2.click();
      ck('⑧ 删除被记录引用的「科研」被阻断',A.data.settings.levelKinds.indexOf('科研')>=0&&
        txt(q('#ntPage')).indexOf('科研')>=0,A.data.settings.levelKinds.join(','));

      // ⑨ 切走再切回仍渲染
      setTab('account');setTab('types');
      ck('⑨ 切走再切回「类型选项」仍渲染两池',
        qa('#ntPage [data-kindadd]').length===2,'inputs='+qa('#ntPage [data-kindadd]').length);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v113';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv113_' + Date.now());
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
  const m = dom.match(/<pre id="__v113">([\s\S]*?)<\/pre>/);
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
