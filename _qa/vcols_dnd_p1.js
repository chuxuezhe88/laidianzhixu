// _qa/vcols_dnd_p1.js —— 列面板拖拽排序的行为断言（无头 Edge 跑真实函数 + 真事件）
//
// 为什么必须有它：
//   拖拽最容易坏的地方不是"能不能拖"，而是**守卫**：非拖柄不进入、非面板不 preventDefault、
//   取消不提交。这些错了都不会抛异常，只会静默改掉列序或让整页变成投递区。
//   所以除了纯函数，还要用真 DragEvent 走一遍委托链。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

let base = fs.readFileSync(APP, 'utf8');

const API = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,refreshAll:refreshAll,',
  '    vcolsReorder:vcolsReorder,vcolsArrOf:vcolsArrOf,commitVcols:commitVcols,',
  '    vcolsPanelHTML:vcolsPanelHTML,curView:curView,vcfgOf:vcfgOf,mobileViewOn:mobileViewOn,',
  '    vcKey:function(){return VCDRAG.key},vcAlive:vcAlive,vcReset:vcReset};',
  '  window.__qaReady=true;',
  '}'
].join('\n');
base = base.replace('/* QA-EXPOSE-ANCHOR */', API + '\n/* QA-EXPOSE-ANCHOR */');

// 探针：先跑纯函数，再用真事件走一遍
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
      var A=window.__api,D=A.data,R={checks:[]};
      function chk(n,ok,got){R.checks.push({n:n,ok:!!ok,got:got})}
      var J=function(x){return JSON.stringify(x)};
      try{
        // ①-④ 纯函数
        chk('下移：0→2',J(A.vcolsReorder(['a','b','c'],0,2))===J(['b','c','a']),A.vcolsReorder(['a','b','c'],0,2));
        chk('上移：2→0',J(A.vcolsReorder(['a','b','c'],2,0))===J(['c','a','b']),A.vcolsReorder(['a','b','c'],2,0));
        chk('原地：1→1 原样',J(A.vcolsReorder(['a','b','c'],1,1))===J(['a','b','c']),A.vcolsReorder(['a','b','c'],1,1));
        chk('越界：0→9 夹到末尾（= 拖到底部）',J(A.vcolsReorder(['a','b','c'],0,9))===J(['b','c','a']),A.vcolsReorder(['a','b','c'],0,9));

        // ⑤ 渲染行序 = cols 序（这条是本方案的前提，也是旧实现的 bug）
        A.ui.page='knowledge';A.ui.tab.knowledge='kno_tbl';A.ui.vcols=true;
        A.ui.vcfg['kno_tbl']={cols:['topicIds','createdAt'],groupBy:'',sortBy:'',sortDir:'asc',collapsed:{}};
        A.refreshAll();
        var p=document.querySelector('[data-vcols-panel]');
        chk('面板已渲染',!!p,!!p);
        var order=[].slice.call(p.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        chk('面板行序 = cols 序',J(order)===J(['topicIds','createdAt']),order);

        // ⑥ 宽屏有拖柄（窄屏那条在第二个进程里验）
        chk('宽屏每个已显示列都有拖柄',
          p.querySelectorAll('[data-vcdrag]').length===order.length,
          p.querySelectorAll('[data-vcdrag]').length);

        // ⑦ 真事件走一遍委托链：把第 1 行拖到第 2 行之前
        function ev(type,el,y){
          var d=new DragEvent(type,{bubbles:true,cancelable:true,clientY:(y||0),dataTransfer:new DataTransfer()});
          el.dispatchEvent(d);return d;
        }
        var rows=p.querySelectorAll('[data-vck]');
        var grip=rows[0].querySelector('[data-vcdrag]');
        var rc=rows[1].getBoundingClientRect();
        var yBelow=Math.round(rc.top+rc.height*0.9);   // 落在下半区 → 插到它后面
        ev('dragstart',grip,0);
        ev('dragover',rows[1],yBelow);
        ev('drop',rows[1],yBelow);
        var after=A.vcfgOf(A.curView()).cols;
        chk('拖放后 cols 已换序',J(after)===J(['createdAt','topicIds']),after);
        chk('拖放后 vcfg 已落盘',!!A.ui.vcfg['kno_tbl']&&J(A.ui.vcfg['kno_tbl'].cols)===J(['createdAt','topicIds']),A.ui.vcfg['kno_tbl']);

        // ⑧ 取消（只 dragstart + dragend，没有 drop）→ 不改配置
        var before=A.ui.vcfg['kno_tbl'].cols.slice();
        var p2=document.querySelector('[data-vcols-panel]');
        var rows2=p2.querySelectorAll('[data-vck]');
        var rc2=rows2[1].getBoundingClientRect();
        ev('dragstart',rows2[0].querySelector('[data-vcdrag]'),0);
        ev('dragover',rows2[1],Math.round(rc2.top+rc2.height*0.9));
        ev('dragend',rows2[0],0);
        var after2=A.ui.vcfg['kno_tbl'].cols;
        chk('Esc/取消 不提交列序',J(before)===J(after2),after2);

        // ⑨ 守卫：拖别的东西（无 VCDRAG.key）不能改配置
        var b3=A.ui.vcfg['kno_tbl'].cols.slice();
        var fake=document.createElement('div');fake.textContent='普通文本';
        document.body.appendChild(fake);
        var d=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()});
        fake.dispatchEvent(d);
        chk('非本面板的 drop 不改配置',J(b3)===J(A.ui.vcfg['kno_tbl'].cols),A.ui.vcfg['kno_tbl'].cols);
        chk('非本面板的 drop 未被 preventDefault',d.defaultPrevented===false,d.defaultPrevented);

        // ⑩ 外部内容（拖文本/拖文件）掠**面板内部**：必须不被接受
        //   这条才是 !VCDRAG.key 守卫的真正用途 —— 守卫没了就会 preventDefault，
        //   然后拿 null 当被拖行去做 insertBefore（抛错 + 列序错乱）。
        var p5=document.querySelector('[data-vcols-panel]');
        var row5=p5.querySelector('[data-vck]');
        var orderBefore=[].slice.call(p5.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        var dv=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()});
        row5.dispatchEvent(dv);
        chk('外部拖拽掠过面板：不被接受（未 preventDefault）',dv.defaultPrevented===false,dv.defaultPrevented);
        var orderAfter=[].slice.call(p5.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        chk('外部拖拽掠过面板：DOM 行序不变',J(orderBefore)===J(orderAfter),orderAfter);
        chk('DOM 中只有一个列面板（没有重复渲染）',
          document.querySelectorAll('[data-vcols-panel]').length===1,
          document.querySelectorAll('[data-vcols-panel]').length);

        // ⑪ 断链：只发 dragstart（真壳里 WebView2 就停在这），再重绘 → 必须自愈
        var p6=document.querySelector('[data-vcols-panel]');
        var rows6=p6.querySelectorAll('[data-vck]');
        ev('dragstart',rows6[0].querySelector('[data-vcdrag]'),0);
        chk('半程拖拽：行进入 dragging 态',String(rows6[0].className||'').indexOf('dragging')>=0,rows6[0].className);
        chk('半程拖拽：状态机已被占用',A.vcKey()!=='',A.vcKey());
        A.refreshAll();
        // 这一条只有 refreshAll 首行的清理能满足：DOM 重建会顺手丢掉半透明行，
        // 但 VCDRAG 是模块级状态，不主动清就会一直挂着（之后靠 alive 守卫才兜住）
        chk('重绘后状态机被清空（不是靠 DOM 重建蒙混过关）',A.vcKey()==='',A.vcKey());
        var p7=document.querySelector('[data-vcols-panel]');
        chk('半程后重绘：无半透明残留',p7.querySelectorAll('.dragging').length===0,p7.querySelectorAll('.dragging').length);
        var ord7=[].slice.call(p7.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        chk('半程后重绘：行序 = cols 序',J(ord7)===J(A.ui.vcfg['kno_tbl'].cols),ord7);

        // ⑫ 自愈之后守卫必须复活：外部内容掠过面板不被接受
        var row7=p7.querySelector('[data-vck]');
        var dv7=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()});
        row7.dispatchEvent(dv7);
        chk('自愈后：外部拖拽掠过面板不被接受',dv7.defaultPrevented===false,dv7.defaultPrevented);

        // ⑬ 半程挂住 → 不重绘直接拖**另一行** → 必须清掉旧状态，以第二次为准
        //   不修的话 from/key 还是第一次的，drop 会算出“原地不动”，列序不提交
        var p9=document.querySelector('[data-vcols-panel]');
        var rows9=p9.querySelectorAll('[data-vck]');
        var base3=A.ui.vcfg['kno_tbl'].cols.slice();
        ev('dragstart',rows9[0].querySelector('[data-vcdrag]'),0);   // 半程挂住（不清）
        ev('dragstart',rows9[1].querySelector('[data-vcdrag]'),0);   // 第二次：应先清旧的再接管
        var rc9=rows9[0].getBoundingClientRect();
        var y9=Math.round(rc9.top+rc9.height*0.2);                   // 上半区 → 插到它前面
        ev('dragover',rows9[0],y9);
        ev('drop',rows9[0],y9);
        var after3=A.ui.vcfg['kno_tbl'].cols;
        chk('半程后再拖另一行：列序以第二次为准',J(after3)===J([base3[1],base3[0]]),after3);

        // ⑭ dragover 已改 DOM、但没有 drop → 重绘必须回滚到配置里的顺序
        A.ui.vcfg['kno_tbl']={cols:['topicIds','createdAt'],groupBy:'',sortBy:'',sortDir:'asc',collapsed:{}};
        A.refreshAll();
        var p10=document.querySelector('[data-vcols-panel]');
        var rows10=p10.querySelectorAll('[data-vck]');
        ev('dragstart',rows10[0].querySelector('[data-vcdrag]'),0);
        var rc10=rows10[1].getBoundingClientRect();
        ev('dragover',rows10[1],Math.round(rc10.top+rc10.height*0.9));
        var moved=[].slice.call(p10.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        chk('拖拽中 DOM 已实时改序',J(moved)===J(['createdAt','topicIds']),moved);
        A.refreshAll();
        var p11=document.querySelector('[data-vcols-panel]');
        var back=[].slice.call(p11.querySelectorAll('[data-vck]')).map(function(x){return x.getAttribute('data-vck')});
        chk('未 drop 就重绘：DOM 回滚到配置序',J(back)===J(['topicIds','createdAt']),back);
        chk('未 drop 就重绘：配置未被改写',J(A.ui.vcfg['kno_tbl'].cols)===J(['topicIds','createdAt']),A.ui.vcfg['kno_tbl'].cols);

        // ⑮ 文件落点守卫：含 Files 的 dragover 必须被拦（否则导航白屏），但不改列序
        var dtF=new DataTransfer();
        try{dtF.items.add(new File(['{}'],'x.json',{type:'application/json'}))}catch(eF){}
        var dvF=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dtF});
        document.body.dispatchEvent(dvF);
        chk('含 Files 的 dragover 被 preventDefault（挡住导航）',dvF.defaultPrevented===true,dvF.defaultPrevented);
        chk('文件掠过不改列序',J(A.ui.vcfg['kno_tbl'].cols)===J(['topicIds','createdAt']),A.ui.vcfg['kno_tbl'].cols);
      }catch(e){R.err=e.message+' | '+(e.stack||'').split('\n')[1]}
      var pre=document.createElement('pre');pre.id='__qa_out';pre.textContent=JSON.stringify(R);
      document.body.appendChild(pre);
    },700);
  }
})();`;

function build() {
  let s = base.replace('</body>', function () { return '<script>' + PROBE + '<' + '/script>\n</body>'; });
  const tmp = path.join(os.tmpdir(), 'wbqa_vcols_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  fs.mkdirSync(tmp, { recursive: true });
  const file = path.join(tmp, 'app.html');
  fs.writeFileSync(file, s, 'utf8');
  return { file, tmp };
}

function runOnce(width, cb) {
  const { file, tmp } = build();
  const args = ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--user-data-dir=' + path.join(tmp, 'prof'),
    '--window-size=' + width + ',900', '--virtual-time-budget=15000',
    '--dump-dom', 'file:///' + file.replace(/\\/g, '/')];
  const p = spawn(EDGE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let dom = '', err = '';
  p.stdout.on('data', function (d) { dom += d.toString(); });
  p.stderr.on('data', function (d) { err += d.toString(); });
  const kill = setTimeout(function () { try { p.kill(); } catch (e) {} }, 180000);
  p.on('error', function (e) { clearTimeout(kill); cb({ fatal: 'RUN_ERROR:' + (e.message || '') }); });
  p.on('close', function (code) {
    clearTimeout(kill);
    const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
    if (!m) return cb({ fatal: 'NO_OUTPUT exit=' + code + ' len=' + dom.length + ' err=' + (err || '').slice(0, 200) });
    const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    let o; try { o = JSON.parse(txt); } catch (e) { return cb({ fatal: 'PARSE_ERR ' + e.message }); }
    cb(o);
  });
}

let pass = 0, fail = 0;
function report(o, tag) {
  if (o.fatal) { fail++; console.log('  [FAIL] ' + tag + ' -> ' + o.fatal); return; }
  if (o.err) { fail++; console.log('  [FAIL] ' + tag + ' 探针抛错 -> ' + o.err); }
  (o.checks || []).forEach(function (c) {
    if (c.ok) { pass++; console.log('  [PASS] ' + c.n); }
    else { fail++; console.log('  [FAIL] ' + c.n + ' -> ' + JSON.stringify(c.got)); }
  });
}

// 宽屏：跑全部；窄屏：只验"没有拖柄"
runOnce(1440, function (o1) {
  report(o1, '宽屏');
  runOnce(800, function (o2) {
    if (o2.fatal) { fail++; console.log('  [FAIL] 窄屏 -> ' + o2.fatal); }
    else {
      const c = (o2.checks || [])[0];
      // 窄屏探针里 ⑥ 会读到 0；用它来判"闸门生效"
      const gripChk = (o2.checks || []).filter(function (x) { return x.n.indexOf('宽屏每个已显示列都有拖柄') >= 0 })[0];
      if (gripChk && gripChk.got === 0) { pass++; console.log('  [PASS] 窄屏不渲染拖柄（闸门生效）'); }
      else { fail++; console.log('  [FAIL] 窄屏不渲染拖柄 -> ' + JSON.stringify(gripChk && gripChk.got)); }
    }
    console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
    process.exit(fail ? 1 : 0);
  });
});
