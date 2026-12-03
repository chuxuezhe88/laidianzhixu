const fs=require('fs'),path=require('path'),os=require('os');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const EDGE=require('./lib/edge');
let s=fs.readFileSync(path.join(ROOT,'工作生活台.html'),'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */','function __qaExpose(){window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,backlinksOf:backlinksOf};window.__qaReady=true;}\n/* QA-EXPOSE-ANCHOR */');
const probe=fs.readFileSync(path.join(__dirname,'probe.js'),'utf8');
s=s.replace('</body>','<script>'+probe+'</'+'script>\n</body>');
// 在 WRITER 之前插入带堆栈的遍历
const tpl='<script>setTimeout(function(){var o={};var api=window.__api;var pv={pageId:"home",viewKey:"due"};try{api.ui.page=pv.pageId;api.ui.tab[pv.pageId]=pv.viewKey;api.refreshAll();o.r=1}catch(e){o.err=e.message;o.stack=(e.stack||"").split("\\n").slice(0,5).join(" || ")}var p=document.createElement("pre");p.id="__e";p.textContent=JSON.stringify(o);document.body.appendChild(p);},900);</'+'script>\n</body>';
s=s.replace('</body>',tpl);
const tmp=path.join(os.tmpdir(),'dbg8_'+Date.now());fs.mkdirSync(tmp,{recursive:true});
const f=path.join(tmp,'a.html');fs.writeFileSync(f,s,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'p'),'--window-size=1440,900','--virtual-time-budget=6000','--dump-dom','file:///'+f.replace(/\\/g,'/')],{stdio:['ignore','pipe','pipe']});
let dom='';p.stdout.on('data',d=>dom+=d);
p.on('close',()=>{const r=dom.match(/<pre id="__e">([\s\S]*?)<\/pre>/);console.log(r?r[1]:'(none)');});
