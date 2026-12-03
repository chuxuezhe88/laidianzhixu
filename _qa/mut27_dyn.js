// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut27_dyn.js —— 【2026-10-28·终验】本轮三项收尾的**动态变异自证**
// 手法与 mut8_dyn 一致：把主文件做定点替换写成副本，交给 port27.js 用 QA_APP 指向副本**实跑**，
// 其断言必须变红（且必须是我们预期的那几条变红 —— 否则是「碰巧红」，不算咬合）。主文件零改动。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 候选跟着当前筛选走（取数退化成「已筛行」→ 候选被自己筛没）',
   // 用 ui.vfilter 直接收窄，而不是调 rowsOf：rowsOf → applyViewFilter → vfilterOf → vfilterDimsOf
   //   → vfilterKindOpts → rowsOf 会无限递归（那是另一个 bug，会以「段异常」形式红，语义不纯）。
   from:"  liveList(ds).forEach(function(r){\n    if(r)push(r.kind,r.kind);\n  });",
   to:"  var __cur=(ui.vfilter[vfilterKey(curView())]||{});\n"+
      "  liveList(ds).forEach(function(r){\n"+
      "    if(__cur.kind&&String(r.kind==null?'':r.kind)!==__cur.kind)return;\n"+
      "    if(r)push(r.kind,r.kind);\n  });",
   expect:['别的记录的池外历史值也没被筛没','筛选生效时候选数量不变']},
  {n:'D2 去掉「与池去重」的 seen 判断（候选出现重复项）',
   from:"    if(Object.prototype.hasOwnProperty.call(seen,k))return;",
   to:"    if(false)return;",
   expect:['候选无重复项']},
  {n:'D3 vfilterKindOpts 里加一句回写 data.settings.levelKinds（污染持久化数据）',
   from:"    if(r)push(r.kind,r.kind);\n  });\n  return out;\n}",
   to:"    if(r)push(r.kind,r.kind);\n  });\n"+
      "  data.settings.levelKinds=out.map(function(o){return o.value});\n  return out;\n}",
   // 注意：段内 restore() 会把池还原，所以「跑完后与加载时一致」那条抓不到持续性污染；
   //   真正咬合的是段内 poolJson0/poolJson1 的逐字对比（下面这条）。
   expect:['data.settings.levelKinds 前后 JSON 逐字一致']},
  {n:'D4 竖线不再受门槛约束（全站视图都长出孤立竖线）',
   // 【v72 锚点同步】形态条插入后 .right = sep + modeBarHTML + vcfgBarHTML，锚点必须带 modeBarHTML(v)
   from:"'<div class=\"right\">'+((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')+vcfgBarHTML(v)+poolBtnHTML()+'</div>'",
   to:"'<div class=\"right\">'+'<span class=\"vcfg-sep\"></span>'+vcfgBarHTML(v)+poolBtnHTML()+'</div>'",
   expect:['应出竖线的视图数 = DOM 里真有 1 条竖线的视图数（不多不少）']},
  {n:'D5 任务页「全部类型」改回 v63 的纯池写法（历史值又筛不到）',
   // 注意：必须**保持 {value,label} 形状**（v63 原文 = kindOptsOf(...).map(...)），
   //   否则变异同时引入「形状缺失」，红的原因就不纯是「纯池」了。
   from:"opts:function(){return kindFilterOpts('task')}",
   to:"opts:function(){return kindOptsOf('task','kind').map(function(k){return{value:k,label:k}})}",
   expect:['任务页页级候选含任务侧池外值']},
  {n:'D6 vfilterDimsOf 的 kind 分支退回纯池（视图筛选条筛不到历史值）',
   from:"      opts=vfilterKindOpts(ds);",
   to:"      opts=fieldOpts(f).map(function(o){return (o&&typeof o==='object')?{value:o.value,label:o.label}:{value:o,label:o}});",
   expect:['home/acttoday 候选含行动侧池外值']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port27.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='',err='';
    p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.stderr.on('data',function(d){err+=d});
    const t=setTimeout(function(){try{p.kill()}catch(e){}},10*60*1000);
    p.on('close',function(code){clearTimeout(t);resolve({code:code,out:out,err:err})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut27_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,real.replace(m.from,function(){return m.to}),'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,6).forEach(function(l){console.log('  ↳ '+l.trim().slice(0,150))});
    if(!(r.code!==0&&caught)){bad++;if(r.err)console.log('  STDERR '+r.err.trim().split('\n')[0].slice(0,160))}
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
