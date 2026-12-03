// _qa/v71n.js —— 【v71】窄屏横向溢出探针（≤820px）
// 为什么单独一套：媒体查询只认**视口宽度**，在 1440 宽的窗口里怎么改 CSS 都测不到；
//   而无头 Edge 的 --window-size 又不等于布局视口（例如 390 实际布局视口约 496），
//   所以本套件**先把真实 innerWidth 打出来**，再由数值探针判断 scrollWidth 是否越界，
//   全程不看截图（截图会骗人：视口被你以为是 390，其实不是）。
// 判定口径：document.documentElement.scrollWidth <= window.innerWidth（容差 1px）。
//   同时列出越界最狠的元素，方便定位是谁撑破了布局。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');
const SIZES=(process.env.SIZES||'800,390').split(',').map(Number);

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

const probe=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var api=window.__api,out={};',
  '      out.innerWidth=window.innerWidth;',
  '      out.docClientWidth=document.documentElement.clientWidth;',
  '      // 越界元素定位：右边缘超出视口最多的一些节点',
  '      function offenders(){',
  '        var w=window.innerWidth,mx=0,who=[];',
  '        var all=document.querySelectorAll("#ntPage *, #ntPage");',
  '        for(var i=0;i<all.length;i++){',
  '          var r=all[i].getBoundingClientRect();',
  '          var over=Math.round(r.right-w);',
  '          if(over>2){',
  '            var tag=all[i].tagName.toLowerCase();',
  '            var cls=String(all[i].className||"").split(" ").slice(0,2).join(".");',
  '            if(over>mx)mx=over;',
  '            if(who.length<6)who.push({t:tag+(cls?"."+cls:""),over:over});',
  '          }',
  '        }',
  '        return {max:mx,who:who};',
  '      }',
  '      out.views=[];',
  '      api.PAGES.forEach(function(p){',
  '        p.views.forEach(function(v){',
  '          api.setPage(p.id);',
  '          api.ui.tab[p.id]=v.key;',
  '          api.refreshAll();',
  '          var sw=document.documentElement.scrollWidth;',
  '          var of=sw>window.innerWidth+1?offenders():null;',
  '          out.views.push({pg:p.id,pf:p.label,vk:v.key,vl:v.label,sw:sw,over:of});',
  '        });',
  '      });',
  '      // 设置页：左导航在窄屏必须是「不撑破」的形态',
  '      out.settings=(function(){',
  '        api.setPage("settings");api.ui.self;api.ui.setTab="account";api.refreshAll();',
  '        var nav=document.querySelector("#ntPage .set-nav");',
  '        var shell=document.querySelector("#ntPage .set-shell");',
  '        var items=document.querySelectorAll("#ntPage .set-navitem");',
  '        var r=nav?nav.getBoundingClientRect():null;',
  '        return {',
  '          navRight:r?Math.round(r.right):null,',
  '          navWidth:r?Math.round(r.width):null,',
  '          navScrollW:nav?nav.scrollWidth:null,',
  '          navClientW:nav?nav.clientWidth:null,',
  '          navOverflowX:nav?getComputedStyle(nav).overflowX:null,',
  '          navDisplay:nav?getComputedStyle(nav).display:null,',
  '          itemCount:items.length,',
  '          itemRects:[].map.call(items,function(x){var b=x.getBoundingClientRect();',
  '            return {l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),w:Math.round(b.width)}}),',
  '          shellCols:shell?getComputedStyle(shell).gridTemplateColumns:null,',
  '          docSW:document.documentElement.scrollWidth',
  '        };',
  '      })();',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },900);',
  '  }',
  '})();'
].join('\n');

let s0=fs.readFileSync(APP,'utf8');
s0=s0.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');
s0=s0.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v71n_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s0,'utf8');

function runAt(width){
  return new Promise(function(resolve){
    const args=['--headless=new','--disable-gpu','--no-sandbox',
      '--force-device-scale-factor=1',
      '--user-data-dir='+path.join(tmp,'prof'+width),
      '--window-size='+width+',900','--virtual-time-budget=40000',
      '--dump-dom','file:///'+file.replace(/\\/g,'/')];
    const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
    let dom='';p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){dom+=d});
    const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
    p.on('close',function(){clearTimeout(kill);resolve(dom)});
  });
}

(async function(){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  for(const w of SIZES){
    console.log('\n########## --window-size='+w+' ##########');
    const dom=await runAt(w);
    const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
    if(!m){console.log('  [FAIL] 无探针输出 len='+dom.length);fail++;continue}
    const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
    let o;try{o=JSON.parse(txt)}catch(e){console.log('  [FAIL] 解析失败 '+e.message);fail++;continue}
    console.log('  实测布局视口 innerWidth = '+o.innerWidth+'  (clientWidth='+o.docClientWidth+')');
    if(o.innerWidth!==w)console.log('  ⚠️ --window-size='+w+' 的实际布局视口是 '+o.innerWidth+'，不是 '+w+'（无头 Edge 有最小值抬升）');
    const views=o.views||[];
    // 【v97】91 → 67（删日历/时间线 24）→ 63（删记账 4）→ 61（删作息 2）
    ok('[v100] 遍历到 63 个视图',views.length===63,views.length);
    const bad=views.filter(function(v){return v.sw>o.innerWidth+1});
    ok('全部 '+views.length+' 个视图在 '+o.innerWidth+'px 下无横向溢出',
      bad.length===0,bad.map(function(v){return {p:v.pf+'/'+v.vl,sw:v.sw,over:v.over}}));
    // 设置页左导航
    const st=o.settings||{};
    ok('设置页同样无横向溢出',st.docSW<=o.innerWidth+1,{sw:st.docSW,iw:o.innerWidth});
    ok('[v96.1] 设置左导航至少 9 项都在 DOM 里（只守下限，避免每加一格就改测试）',(st.itemRects||[]).length>=9,(st.itemRects||[]).length);
    if(o.innerWidth<=820){
      // 窄屏允许两种形态：① 上下堆叠（shell 单列）② 左导航变横向滚动条。
      //   ⚠️ 不能要求「导航项右边缘都在视口内」——横向滚动容器里的项本来就在视口外。
      const cols=String(st.shellCols||'').trim().split(/\s+/).filter(Boolean);
      const stacked=cols.length<=1;
      const scrollable=(st.navOverflowX==='auto'||st.navOverflowX==='scroll');
      ok('窄屏左导航已改造：上下堆叠 或 横向滚动（二者之一）',
        stacked||scrollable,{cols:st.shellCols,ofx:st.navOverflowX});
      ok('窄屏导航内容若超出宽度，必须可横向滚动（不能靠页面横向滚动）',
        st.navScrollW<=st.navClientW+1||scrollable,
        {sw:st.navScrollW,cw:st.navClientW,ofx:st.navOverflowX});
    }
  }
  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
})();
