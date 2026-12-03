// v131 非 file 环境状态栏：http(s) 下必须是“未配置云同步”，不能复用 file:// 文案
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const server=http.createServer((req,res)=>{
  const u=decodeURIComponent((req.url||'/').split('?')[0]);
  const rel=u==='/'?'工作生活台.html':u.replace(/^\/+/,'');
  const abs=path.resolve(ROOT,rel);
  if(!abs.startsWith(ROOT+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile()){res.writeHead(404);res.end('not found');return}
  res.writeHead(200,{'content-type':MIME[path.extname(abs)]||'application/octet-stream','cache-control':'no-store'});
  fs.createReadStream(abs).pipe(res);
});
function strip(s){return String(s||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').trim()}
server.listen(0,'127.0.0.1',()=>{
  const port=server.address().port;const url=`http://127.0.0.1:${port}/`;const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'v131status_'));
  const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=496,900','--virtual-time-budget=8000','--dump-dom',url],{stdio:['ignore','pipe','pipe']});
  let out='';p.stdout.on('data',d=>out+=d);
  const timer=setTimeout(()=>{try{p.kill()}catch(e){}},30000);
  p.on('close',()=>{
    clearTimeout(timer);server.close();
    const m=out.match(/<strong[^>]*id="localStateText"[^>]*>[\s\S]*?<\/strong>/);
    const tag=m?m[0]:'';
    const text=m?strip(m[0].replace(/^[\s\S]*?>/,'')):null;
    const title=(tag.match(/title="([^"]*)"/)||[])[1]||'';
    let pass=0,fail=0;const ck=(n,c,x)=>{if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x?'  → '+x:''))}};
    ck('① http 状态栏显示“未配置云同步”',text==='未配置云同步',text);
    ck('② http 状态栏 title 不包含 file:// 原因',title.indexOf('file://')<0,title);
    console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败 =====');
    process.exit(fail?1:0);
  });
});
