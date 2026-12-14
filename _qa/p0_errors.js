// _qa/p0_errors.js —— P0-B / P0-C：导入可回滚 + 失败可见
//
// 为什么要有它：
//   ① 旧导入是「解析成功就换掉整个库并落盘」——一次手滑，无预览、无快照、无提示，回不了头。
//   ② 全站 38 处 catch 空吞 —— 失败不留痕，用户看到的是「界面正常、数据没写成」。
//
// 判定（8 条）：
//   ① safe() 记下 ctx 与消息，并返回 fallback
//   ② 错误环上限 50 条（写 60 条后仍是 50）
//   ③ 清空日志可用
//   ④ 导入先进预览（#modalRoot 里出现「导入预览」，不直接改数据）
//   ⑤ 未知字段被识别为「将丢弃」（normalize 白名单是静默的，预览必须显式告诉用户）
//   ⑥ 取消后数据零改动
//   ⑦ 确认导入 → 生效 + 留快照 + 回滚后回到导入前
//   ⑧ 设置 → 诊断页渲染出快照行与恢复按钮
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
  var R={checks:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api&&window.__qaApi2){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function ck(name,ok,note){R.checks.push([name,!!ok,note||''])}
  ready(function(){
    var Q=window.__qaApi2,A=window.__api;
    try{
      // ① safe 留痕 + fallback
      var fb=Q.safe('test.safe',function(){throw new Error('boom-42')},'FB');
      var arr=Q.errList(),last=arr[arr.length-1]||{};
      ck('① safe 留痕并返回 fallback',fb==='FB'&&last.ctx==='test.safe'&&/boom-42/.test(last.msg||''),
        'fb='+fb+' ctx='+last.ctx);

      // ② 环形上限 50
      for(var i=0;i<60;i++)Q.pushErr('test.ring',new Error('e'+i));
      ck('② 错误环上限 50',Q.errList().length===50,'len='+Q.errList().length);

      // ③ 清空可用
      Q.errClear();
      ck('③ 清空日志',Q.errList().length===0,'len='+Q.errList().length);

      // ④ 先预览（不直接改数据）
      var before=Q.getData().dev.tasks.length;
      var doc={version:87,dev:{tasks:[{id:'imp-1',title:'导入任务',status:'待开始',updatedAt:Date.now(),deletedAt:''}]},myLegacy:{x:1}};
      Q.stageImport(doc,'测试','');
      var root=document.querySelector('#modalRoot');
      ck('④ 导入先进预览',
        !!(A.ui.modal&&A.ui.modal.type==='imp'&&root&&/导入预览/.test(root.textContent||'')),
        'modal='+(A.ui.modal&&A.ui.modal.type)+' 数据条数='+Q.getData().dev.tasks.length+'/'+before);

      // ⑤ 未知字段可识别
      var rep=Q.normalizeReport(doc);
      var hit=(rep.dropped||[]).filter(function(d){return d.path==='myLegacy'}).length;
      ck('⑤ 未知字段被标为丢弃',hit>0,JSON.stringify(rep.dropped));

      // ⑥ 取消零改动
      Q.cancelImport();
      ck('⑥ 取消后数据未变',Q.getData().dev.tasks.length===before,'');

      // ⑦ 确认 → 快照 → 回滚
      Q.stageImport(doc,'测试','');
      Q.applyImport('overwrite',{confirmed:true});
      var after=Q.getData().dev.tasks.length;
      var top=Q.snapList()[0]||{};
      var restored=Q.snapRestore(top.key);
      var back=Q.getData().dev.tasks.length;
      ck('⑦ 导入生效 + 快照 + 回滚',after===1&&top.tag==='import'&&restored===true&&back===before,
        'after='+after+' tag='+top.tag+' back='+back+' before='+before);

      // ⑧ 诊断页（先留一条错误，确保「最近错误」区块与清空按钮真的渲染出来）
      Q.safe('test.diag',function(){throw new Error('diag-boom')},null);
      A.ui.page='settings';A.ui.setTab='diag';A.refreshAll();
      var page=document.querySelector('#ntPage'),html=page?page.innerHTML:'';
      var hasDiag=/诊断/.test(html),hasSnap=/data-act="snaprestore"/.test(html),hasErr=/data-act="errclear"/.test(html);
      ck('⑧ 诊断页有快照与恢复按钮',hasDiag&&hasSnap&&hasErr,
        'len='+html.length+' 诊断='+hasDiag+' 快照按钮='+hasSnap+' 清空按钮='+hasErr
        +' snaps='+(Q.snapList()||[]).length+' errs='+Q.errList().length);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__p0e';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp0e_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p0e">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, extra] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + extra : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
