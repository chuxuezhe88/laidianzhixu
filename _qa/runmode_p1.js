// _qa/runmode_p1.js —— 运行方式与权限判据的行为断言（无头 Edge 跑真实函数）
//
// 为什么必须有它：
//   「窗口拖窄就变成手机只读」这个 bug，静态断言看不出来 —— 代码长得完全正常，
//   要真的把 innerWidth 改小、再看 fieldWritable 的返回值，才知道有没有修好。
//
//   断言分两组：
//     A 权限组：窄窗可写 / 移动壳只读 / 宿主切换即时生效
//     B 运行方式组：file:// 下能力清单与状态栏文案必须说真话
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

let s = fs.readFileSync(APP, 'utf8');

const API = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,refreshAll:refreshAll,store:store,',
  '    runMode:runMode,protoOnline:protoOnline,capRows:capRows,capPanelHTML:capPanelHTML,syncStatusUI:syncStatusUI,',
  '    isMobileShell:isMobileShell,mobileViewOn:mobileViewOn,',
  '    fieldWritable:fieldWritable,recordCreatable:recordCreatable,mobileReadonlyBanner:mobileReadonlyBanner,',
  '    inSandbox:inSandbox};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

s = s.replace('/* QA-EXPOSE-ANCHOR */', API + '\n/* QA-EXPOSE-ANCHOR */');

const PROBE = String.raw`
(function(){
  var t=0;
  (function poll(){
    if(window.__qaReady&&window.__api&&window.__api.data){run();return}
    if(t++>400)return;
    setTimeout(poll,20);
  })();
  function run(){
    setTimeout(function(){
      var A=window.__api,R={checks:[]};
      function chk(n,ok,got){R.checks.push({n:n,ok:!!ok,got:got})}
      // 把窗口宽度改成窄屏；改不动就返回 false，让断言如实报错（不静默跳过）
      function setW(v){
        try{Object.defineProperty(window,'innerWidth',{value:v,configurable:true});}catch(e){}
        return window.innerWidth===v;
      }
      try{
        // ============ A 权限组 ============
        chk('桌面环境：isMobileShell() 为假',A.isMobileShell()===false,A.isMobileShell());
        chk('桌面环境：collection 可写',A.fieldWritable('collection','title')===true,A.fieldWritable('collection','title'));

        var okW=setW(790);
        chk('窄窗模拟生效（innerWidth 可被改写）',okW,window.innerWidth);
        chk('窄窗下 mobileViewOn() 为真（交互形态仍按宽度降级）',A.mobileViewOn()===true,A.mobileViewOn());
        // 核心：这就是修复点。改前这里会返回 false → 整个应用只读
        chk('窄窗下 fieldWritable 仍为真（修复：权限不再看宽度）',
          A.fieldWritable('collection','title')===true,A.fieldWritable('collection','title'));
        chk('窄窗下 recordCreatable 仍为真',A.recordCreatable('task')===true,A.recordCreatable('task'));
        chk('窄窗下不出只读横幅',A.mobileReadonlyBanner('collection')==='',A.mobileReadonlyBanner('collection'));

        // 移动壳：立刻只读
        window.WBWidget={publish:function(){}};
        chk('注入 WBWidget 后 isMobileShell() 为真',A.isMobileShell()===true,A.isMobileShell());
        chk('移动壳：collection 标题不可写',A.fieldWritable('collection','title')===false,A.fieldWritable('collection','title'));
        chk('移动壳：task 不可建',A.recordCreatable('task')===false,A.recordCreatable('task'));
        // 横幅只挂在「整块没进白名单」的数据集上（level）；collection 是半可写，
        //   挂横幅反而制造噪音 —— 这是既有的口径，这里把它钉住，避免以后被"统一化"改坏。
        chk('移动壳：整块只读的数据集出横幅',A.mobileReadonlyBanner('level').indexOf('只读')>=0,A.mobileReadonlyBanner('level').slice(0,40));
        chk('移动壳：半可写数据集不出横幅（避免噪音）',A.mobileReadonlyBanner('collection')==='',A.mobileReadonlyBanner('collection'));
        chk('移动壳：action 仍按白名单可写',A.fieldWritable('action','status')===true,A.fieldWritable('action','status'));
        delete window.WBWidget;
        chk('移除宿主后恢复可写',A.fieldWritable('collection','title')===true,A.fieldWritable('collection','title'));

        // 宽窗 + 移动壳（平板横屏）：仍然是受限，因为判据是宿主不是宽度
        setW(1440);
        window.WBWidget={};
        chk('宽屏移动壳仍受限（判据是宿主）',A.fieldWritable('collection','title')===false,A.fieldWritable('collection','title'));
        delete window.WBWidget;
        setW(1440);

        // ============ B 运行方式组 ============
        chk('file:// 下 runMode() = file',A.runMode()==='file',A.runMode());
        var rows=A.capRows();
        chk('能力清单恰 3 项',rows.length===3,rows.length);
        var sync=rows.filter(function(r){return r.k==='云端同步'})[0];
        chk('file:// 下云同步标为不可用',sync&&sync.ok===false,sync&&sync.ok);
        chk('不可用原因指向 file:// 协议（不是"没配置"）',
          sync&&sync.why.indexOf('file://')>=0,sync&&sync.why);
        var exp=rows.filter(function(r){return r.k.indexOf('导出')>=0})[0];
        chk('导出能力在 file:// 下仍可用',exp&&exp.ok===true,exp&&exp.ok);

        var panel=A.capPanelHTML();
        chk('能力面板写出运行方式',panel.indexOf('本地文件（file://）')>=0,panel.slice(0,60));
        chk('能力面板列出不可用项',panel.indexOf('云端同步')>=0&&panel.indexOf('不可用')>=0,panel.length);

        A.syncStatusUI();
        var el=document.getElementById('localStateText');
        chk('状态栏文案点明「本地打开 · 无云同步」',el&&el.textContent==='本地打开 · 无云同步',el&&el.textContent);
        chk('状态栏 title 解释原因',el&&el.title.indexOf('file://')>=0,el&&el.title.slice(0,30));

        // 协议判据：tauri: 必须算在线（macOS/Linux 壳的 origin），file: 不算
        chk('protoOnline 认 tauri:',A.protoOnline('tauri:')===true,A.protoOnline('tauri:'));
        chk('protoOnline 认 https:',A.protoOnline('https:')===true,A.protoOnline('https:'));
        chk('protoOnline 不认 file:',A.protoOnline('file:')===false,A.protoOnline('file:'));
        chk('protoOnline 不认未知协议',A.protoOnline('chrome-extension:')===false,A.protoOnline('chrome-extension:'));

        // 壳模式：runMode 立刻切换
        window.WBHost={};
        chk('注入 WBHost 后 runMode() = shell',A.runMode()==='shell',A.runMode());
        delete window.WBHost;
        chk('移除后回到 file',A.runMode()==='file',A.runMode());

        // WBHost 不能是移动壳名：桌面壳若叫 WBWidget 会全站只读
        window.WBHost={};
        chk('WBHost 不触发移动壳判据',A.isMobileShell()===false,A.isMobileShell());
        // 文案去 Windows 化：同一份页面拿到 macOS 上不能写着「Windows 应用」
        window.WBHost={};
        var panelShell=A.capPanelHTML();
        chk('桌面壳文案 = 桌面应用',panelShell.indexOf('桌面应用')>=0,panelShell.slice(0,40));
        chk('能力面板不含「Windows」字样',panelShell.indexOf('Windows')<0,
          panelShell.indexOf('Windows')>=0?'含 Windows':'ok');
        delete window.WBHost;
        delete window.WBHost;
      }catch(e){R.err=e.message+' | '+(e.stack||'').split('\n')[1]}
      var pre=document.createElement('pre');pre.id='__qa_out';pre.textContent=JSON.stringify(R);
      document.body.appendChild(pre);
    },700);
  }
})();`;

s = s.replace('</body>', function () { return '<script>' + PROBE + '<' + '/script>\n</body>'; });

const tmp = path.join(os.tmpdir(), 'wbqa_runmode_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const args = ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'),
  '--window-size=1440,900', '--virtual-time-budget=15000',
  '--dump-dom', 'file:///' + file.replace(/\\/g, '/')];

const p = spawn(EDGE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '', err = '';
p.stdout.on('data', function (d) { dom += d.toString(); });
p.stderr.on('data', function (d) { err += d.toString(); });
const kill = setTimeout(function () { try { p.kill(); } catch (e) {} }, 240000);
p.on('error', function (e) { clearTimeout(kill); console.log('RUN_ERROR:' + (e.message || '')); });
p.on('close', function (code) {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT exit=' + code + ' len=' + dom.length + ' err=' + (err || '').slice(0, 300)); process.exit(1); }
  const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  let o; try { o = JSON.parse(txt); } catch (e) { console.log('PARSE_ERR ' + e.message + '\n' + txt.slice(0, 800)); process.exit(1); }
  let pass = 0, fail = 0;
  if (o.err) { console.log('  [FAIL] 探针抛错 -> ' + o.err); fail++; }
  (o.checks || []).forEach(function (c) {
    if (c.ok) { pass++; console.log('  [PASS] ' + c.n); }
    else { fail++; console.log('  [FAIL] ' + c.n + ' -> ' + JSON.stringify(c.got)); }
  });
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
});
