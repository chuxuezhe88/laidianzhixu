// _qa/batch.js —— 全量回归批处理（串行跑一组 runner / 变异自证文件，逐文件落日志）
// 用法：node _qa/batch.js <组名> <文件1> <文件2> ...
//   · 每个文件用当前 node 起子进程（Edge 由各 runner 自己 spawn，互不干扰）
//   · 完整输出落 <tmp>/qa26log/<组名>/<文件>.log；屏幕只打摘要行
//   为什么需要它：31 个套件 + 38 个变异文件逐个手敲太慢，且需要并行分组压时间。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');

const group=process.argv[2]||'g';
const files=process.argv.slice(3);
const dir=path.join(os.tmpdir(),'qa26log',group);
fs.mkdirSync(dir,{recursive:true});

const SUM=/PASS \d+ \/ FAIL \d+|结果:\s*\d+ 通过 \/ \d+ 失败|变异自证[:：].*|[\u2705\u274c]|\[!!\]|汇总/;

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,file)],
      {cwd:path.resolve(__dirname,'..'),stdio:['ignore','pipe','pipe']});
    let out='',err='';
    p.stdout.setEncoding('utf8');
    p.stderr.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.stderr.on('data',function(d){err+=d});
    const t=setTimeout(function(){try{p.kill()}catch(e){}},20*60*1000);
    p.on('close',function(code){clearTimeout(t);resolve({code:code,out:out,err:err})});
  });
}

(async function(){
  const rows=[];
  for(const f of files){
    const started=Date.now();
    const r=await runOne(f);
    const secs=Math.round((Date.now()-started)/1000);
    fs.writeFileSync(path.join(dir,f.replace(/\.js$/,'')+'.log'),r.out+'\n--- STDERR ---\n'+r.err,'utf8');
    const lines=r.out.split('\n').filter(function(l){return SUM.test(l)});
    const fails=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    rows.push({f:f,code:r.code,secs:secs,lines:lines,fails:fails.slice(0,6),err:(r.err||'').slice(0,200)});
    console.log('### '+f+'  exit='+r.code+'  '+secs+'s');
    lines.slice(0,4).forEach(function(l){console.log('    '+l.trim())});
    if(fails.length)console.log('    （[FAIL] 共 '+fails.length+' 条，首条：'+fails[0].trim().slice(0,140)+'）');
    if(r.err&&r.err.trim())console.log('    STDERR: '+r.err.trim().split('\n')[0].slice(0,160));
  }
  const bad=rows.filter(function(x){return x.code!==0});
  console.log('\n===== 组 '+group+' 汇总: '+rows.length+' 个文件，非零退出 '+bad.length+' =====');
  bad.forEach(function(x){console.log('  ✗ '+x.f+'  exit='+x.code+'  '+(x.lines[0]||'').trim())});
  fs.writeFileSync(path.join(dir,'_summary.json'),JSON.stringify(rows,null,1),'utf8');
  process.exit(bad.length?1:0);
})();
