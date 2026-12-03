// v130 原生桥契约（浏览器假宿主）：影子启动 / 导出走 saveJson / 导入走 pickJson（4 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const shadow={version:7,settings:{name:'SHADOW-MARKER'},dev:{tasks:[]}};
const fake=`<script>window.__native={saved:0,picked:0,saveText:''};window.WBWidget={publish:function(){},readData:function(){return ${JSON.stringify(JSON.stringify(shadow))}},saveData:function(){return true},pickJson:function(cb){__native.picked++;__native.pickCb=cb},saveJson:function(n,c,cb){__native.saved++;__native.saveText=c;if(typeof window[cb]==='function')window[cb](true)}};<\/script>`;
const probe=`(function(){function ready(cb){var t=0;(function p(){if(window.__qaReady||document.querySelector('#appName')){cb();return}if(t++>300)return;setTimeout(p,10)})()}
ready(function(){setTimeout(function(){var R={checks:[],err:null};function ck(n,o,x){R.checks.push([n,!!o,x||''])}try{
  ck('① 主存储为空时从私有影子启动',document.querySelector('#appName').textContent==='SHADOW-MARKER',document.querySelector('#appName').textContent);
  ck('② 影子启动后外观仍是 notebook',document.documentElement.getAttribute('data-appearance')==='notebook','');
  document.querySelector('#btnBackup2').click();
  ck('③ 导出走原生 saveJson 且是 laidian 包装',__native.saved===1&&__native.saveText.indexOf('"format": "laidian"')>=0,'saved='+__native.saved);
  var nav=document.querySelector('.nav-link[data-page=settings]');if(nav)nav.click();
  setTimeout(function(){var tab=Array.prototype.filter.call(document.querySelectorAll('.set-navitem'),function(e){return (e.textContent||'').indexOf('数据与备份')>=0})[0];if(tab)tab.click();
    setTimeout(function(){var txt=document.querySelector('#ntPage').innerText;
      ck('④ 原生环境识别为 Android 应用，且不再报“连接本地数据文件不可用”',txt.indexOf('当前运行方式：Android 应用')>=0&&txt.indexOf('连接本地数据文件')<0&&!document.querySelector('[data-act=pickfile]'),txt.slice(0,300));
      var b=document.querySelector('[data-act=import]');if(b)b.click();
      ck('⑤ 导入走原生 pickJson',__native.picked===1,'picked='+__native.picked);
      var pre=document.createElement('pre');pre.id='__v130n';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
    },250);
  },350);
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message);var pre=document.createElement('pre');pre.id='__v130n';pre.textContent=JSON.stringify(R);document.body.appendChild(pre)}
},500)})})();`;
const tmp=path.join(os.tmpdir(),'wbv130n_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'a.html');let h=fs.readFileSync(APP,'utf8');h=h.replace('</head>',fake+'</head>');const at=h.lastIndexOf('</body>');h=h.slice(0,at)+'<script>'+probe+'</'+'script>'+h.slice(at);fs.writeFileSync(file,h);
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=496,900','--virtual-time-budget=12000','--dump-dom','file:///'+file.replace(/\\/g,'/')],{stdio:['ignore','pipe','pipe']});const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},60000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v130n">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
