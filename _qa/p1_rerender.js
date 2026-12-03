// _qa/p1_rerender.js —— 局部重绘探针（D3）：4 条高频路径都不许重建侧栏
//
// 为什么要有它：refreshAll() 会把侧栏 / 顶栏 / 正文 / 详情 / 弹窗全部重建一次。
//   高频交互（勾选、行内编辑、快速新增、筛选）里侧栏其实什么都没变 —— 重建的代价是
//   滚动位置跳动、输入焦点丢失，以及大列表下可感知的卡顿。
//
// 覆盖的四条路径（每条都断言三件事：侧栏导航树零重建 / 正文有重绘 / 效果真的发生了）：
//   ① 勾选完成态        onChange  data-chk
//   ② 行内编辑           onChange  data-pf（select / date / number）
//   ③ 快速新增           onKeydown data-qadd（回车）
//   ④ 页级筛选           onChange  data-pgfilter
//
// ⚠️ 只盯 #ntTree（导航树）：statusUI() 会合法更新侧栏底部的状态文字，那不是重建。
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
  var R={scenarios:[]};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function go(pid,tab){var A=window.__api;A.ui.page=pid;if(tab)A.ui.tab[pid]=tab;A.refreshAll()}
  function watch(){
    var nav=document.querySelector('#ntTree'),page=document.querySelector('#ntPage');
    var c={nav:0,page:0};
    var m1=new MutationObserver(function(ms){c.nav+=ms.length});
    var m2=new MutationObserver(function(ms){c.page+=ms.length});
    m1.observe(nav,{childList:true,subtree:true,attributes:true,characterData:true});
    m2.observe(page,{childList:true,subtree:true,attributes:true,characterData:true});
    return {c:c,stop:function(){m1.disconnect();m2.disconnect()}};
  }
  function fire(el,type){el.dispatchEvent(new Event(type,{bubbles:true}))}
  function rec(name,sc,w){
    w.stop();
    R.scenarios.push({name:name,nav:sc.nav,page:sc.page,effect:sc.effect,note:sc.note});
  }
  ready(function(){
    setTimeout(function(){
      // ① 勾选完成态
      go('action','act_tbl');
      setTimeout(function(){
        var box=document.querySelector('#ntPage input[data-chk]');
        if(!box){R.scenarios.push({name:'勾选完成态',skip:'没有勾选框'});step2();return}
        var ds=box.getAttribute('data-chk'),id=box.getAttribute('data-id');
        var r=window.__api.findById(window.__api.dsList(ds),id);
        var before=r.status||r.done||'';
        var w=watch(); box.click();
        setTimeout(function(){
          var after=r.status||r.done||'';
          rec('勾选完成态',{nav:w.c.nav,page:w.c.page,effect:before!==after,note:before+' → '+after},w);
          step2();
        },250);
      },250);

      // ② 行内编辑（右侧详情面板里的 select —— 表格单元格是只读的，编辑发生在面板）
      function step2(){
        go('action','act_tbl');
        setTimeout(function(){
          var A=window.__api;
          var row=document.querySelector('#ntPage tr[data-id]');
          if(!row){R.scenarios.push({name:'行内编辑',skip:'表格里没有行'});step3();return}
          try{A.openRecord('action',row.getAttribute('data-id'))}catch(e){}
          setTimeout(function(){
            var sel=document.querySelector('#detailPanel select[data-pf]');
            if(!sel){R.scenarios.push({name:'行内编辑',skip:'详情面板里没有 select 字段'});step3();return}
            var k=sel.getAttribute('data-pf');
            var opts=[].slice.call(sel.options).filter(function(o){return o.value&&o.value!==sel.value});
            if(!opts.length){R.scenarios.push({name:'行内编辑',skip:'下拉只有一个可选项'});step3();return}
            var r=A.findById(A.dsList('action'),row.getAttribute('data-id'));
            var before=r?r[k]:null;
            var w=watch();
            sel.value=opts[0].value; fire(sel,'change');
            setTimeout(function(){
              var after=r?r[k]:null;
              rec('行内编辑',{nav:w.c.nav,page:w.c.page,effect:before!==after,note:k+': '+before+' → '+after},w);
              step3();
            },250);
          },250);
        },250);
      }

      // ③ 快速新增（快捷键输入条 + 回车）
      function step3(){
        go('action','act_tbl');
        setTimeout(function(){
          var inp=document.querySelector('#ntPage input[data-qadd]');
          if(!inp){R.scenarios.push({name:'快速新增',skip:'当前视图没有快捷键输入条'});step4();return}
          var ds=inp.getAttribute('data-qadd');
          var n0=window.__api.dsList(ds).length;
          var w=watch();
          inp.value='__rerender_probe__';
          inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
          setTimeout(function(){
            var n1=window.__api.dsList(ds).length;
            rec('快速新增',{nav:w.c.nav,page:w.c.page,effect:n1>n0,note:ds+' '+n0+' → '+n1},w);
            step4();
          },250);
        },250);
      }

      // ④ 页级筛选（任务页有 sel：关卡 / 类型）
      function step4(){
        go('task','tsk_tbl');
        setTimeout(function(){
          var sel=document.querySelector('#ntPage select[data-pgfilter]');
          if(!sel){R.scenarios.push({name:'页级筛选',skip:'当前页没有页级筛选条'});done();return}
          var opts=[].slice.call(sel.options).filter(function(o){return o.value});
          if(!opts.length){R.scenarios.push({name:'页级筛选',skip:'筛选项为空（没有可选值）'});done();return}
          var rows0=document.querySelectorAll('#ntPage tbody tr,[data-id]').length;
          var w=watch();
          sel.value=opts[0].value; fire(sel,'change');
          setTimeout(function(){
            var rows1=document.querySelectorAll('#ntPage tbody tr,[data-id]').length;
            rec('页级筛选',{nav:w.c.nav,page:w.c.page,effect:rows1>0,note:'行数 '+rows0+' → '+rows1},w);
            done();
          },250);
        },250);
      }

      function done(){
        var pre=document.createElement('pre');pre.id='__p1';pre.textContent=JSON.stringify(R);
        document.body.appendChild(pre);
      }
    },200);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp1_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let s = fs.readFileSync(APP, 'utf8');
const at = s.lastIndexOf('</body>');
if (at < 0) { console.log('✗ 找不到 body 结束标签'); process.exit(1); }
s = s.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + s.slice(at);
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=25000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (d) => (dom += d));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p1">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (!r.scenarios || !r.scenarios.length) { console.log('✗ 没有跑出任何场景'); process.exit(1); }

  let pass = 0, fail = 0;
  for (const sc of r.scenarios) {
    if (sc.skip) { console.log('  [SKIP] ' + sc.name + '  → ' + sc.skip); continue; }
    const ok = sc.effect === true && sc.nav === 0 && sc.page > 0;
    if (ok) pass++; else fail++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + sc.name +
      '  → 侧栏 ' + sc.nav + ' / 正文 ' + sc.page + ' / 效果 ' + (sc.effect ? '✓' : '✗') +
      (sc.note ? '（' + sc.note + '）' : ''));
  }
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
});
