// _qa/p2_data_size.js —— 数据规模压测（E3）：2 万条记录还能不能存、能存多久、读回来是否无损
//
// 为什么要有它：整份 JSON 单文档 + localStorage 约 5–10 MB，而 PRD 的容量假设是「<2000 条」，
//   这个假设从来没有被代码或测试兜住。真实风险不是"变慢"，是某天早上「保存失败」且没有出路。
//
// 判定：
//   ① 2 万条写入 localStorage 不抛错
//   ② 经 normalize 白名单读回**条数一致**（不静默丢数据）
//   ③ 序列化 + 写入 < 1500 ms；整页重绘 < 4000 ms
//   ④ 打印真实体积，并核对与文档里的 3 MB 预警阈值是否匹配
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
  function waitReady(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  waitReady(function(){
    var out={},A=window.__api,d=A.data;
    try{
      // 造数：8000 行动 + 6000 打卡 + 6000 笔记 = 20,000（【v94】记账删除后，原 4000 流水额度改由笔记承担）
      var i,today=new Date(),ymd=today.getFullYear()+'-'+('0'+(today.getMonth()+1)).slice(-2)+'-'+('0'+today.getDate()).slice(-2);
      var act=d.dev.actions[0]||{},hab=(d.habit.defs[0]||{}).id||'';
      for(i=0;i<8000;i++)d.dev.actions.push({id:'stress-a'+i,title:'压测行动 '+i,status:'待办',taskId:'',startDate:ymd,dueDate:'',completedAt:'',updatedAt:Date.now(),deletedAt:''});
      for(i=0;i<6000;i++)d.habit.logs.push({id:'stress-h'+i,habitId:hab,date:ymd,grade:'绿',value:'',note:'',updatedAt:Date.now(),deletedAt:''});
      for(i=0;i<6000;i++)d.content.notes.push({id:'stress-n'+i,title:'压测笔记 '+i,body:'',topicIds:[],sourceIds:[],createdAt:ymd,updatedAt:Date.now(),deletedAt:''});
      out.total=20000;

      var t0=performance.now();
      var txt=JSON.stringify(d);
      var t1=performance.now();
      localStorage.setItem('wb_xiren_data_v1',txt);
      var t2=performance.now();
      out.serializeMs=Math.round(t1-t0);
      out.writeMs=Math.round(t2-t1);
      out.bytes=txt.length;

      // 读回：必须经 normalize 白名单，条数一致才算无损
      var back=A.normalize(JSON.parse(localStorage.getItem('wb_xiren_data_v1')));
      out.actions=back.dev.actions.length;out.logs=back.habit.logs.length;
      out.notes=back.content.notes.length;
      out.lossless=(out.actions===d.dev.actions.length&&out.logs===d.habit.logs.length&&
        out.notes===d.content.notes.length);

      var t3=performance.now();
      A.ui.page='action';A.ui.tab.action='act_tbl';A.refreshAll();
      out.renderMs=Math.round(performance.now()-t3);
    }catch(e){out.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__p2';pre.textContent=JSON.stringify(out);document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp2_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let s = fs.readFileSync(APP, 'utf8');
const at = s.lastIndexOf('</body>');
s = s.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + s.slice(at);
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (d) => (dom += d));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p2">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (r.err) { console.log('✗ 压测中抛错：' + r.err); process.exit(1); }

  const MB = (r.bytes / 1024 / 1024);
  const checks = [
    ['2 万条经 normalize 读回无损', r.lossless === true,
      ['行动', r.actions, '打卡', r.logs, '笔记', r.notes].join(' ')],
    ['序列化 < 1500 ms', r.serializeMs < 1500, r.serializeMs + ' ms'],
    ['写 localStorage < 1500 ms', r.writeMs < 1500, r.writeMs + ' ms'],
    ['整页重绘 < 4000 ms', r.renderMs < 4000, r.renderMs + ' ms'],
    ['体积 < 5 MB（localStorage 安全线）', MB < 5, MB.toFixed(2) + ' MB'],
  ];
  let bad = 0;
  for (const [name, ok, extra] of checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + extra : ''));
  }
  console.log('  提示：3 MB 是页面里的预警阈值（DOC_WARN_BYTES），2 万条约 ' + MB.toFixed(1) + ' MB');
  console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
