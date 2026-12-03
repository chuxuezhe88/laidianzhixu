// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut13_dyn.js —— 【2026-10-16】图书馆四字段改单选 的**动态变异自证**（变异副本交给 port14 实跑）
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 normalize 丢掉规整调用（数组值原样进内存）',
   from:"      d[g][kk]=normList(src[kk]);\n      normSelectFields(kk,d[g][kk]);   // 【2026-10-16】单值字段的历史数组值规整（多选→单选的结构适配）",
   to:"      d[g][kk]=normList(src[kk]);",
   expect:['四字段全部为字符串（缺失字段除外）','多元素案例：「卡片笔记写作法」[tp1,tp3] → 首元素 tp1']},
  {n:'D2 sourceIdsMatch 单值兼容被拆（来源反链失效）',
   from:"  var list=Object.prototype.toString.call(arr)==='[object Array]'?arr:[arr];",
   to:"  if(Object.prototype.toString.call(arr)!=='[object Array]')return false;\n  var list=arr;",
   expect:['笔记面板关联区出现「收藏」组','sourceIdsMatch 单值命中（字符串）']},
  {n:'D3 主题标签回退 tags（编辑器又变芯片）',
   from:"{key:'topicIds',label:'主题标签',type:'select',options:function(){return topicOpts()}}",
   to:"{key:'topicIds',label:'主题标签',type:'tags',options:function(){return topicOpts()}}",
   expect:['主题标签 = select','主题字段无芯片残留']},
  {n:'D4 下拉保存被短路（面板 data-pf change 不写回数据）',
   // ⚠️ 页面里有**两处** data-pf change 处理（4716 面板版带 touch/refreshAll、4762 弹窗版）——
   //    port14 测的是 #detailPanel → 锚点必须锁**面板版**（此前锁错版本导致假绿，实测教训）
   // 【素质 v2·2026-10-19】原锚点含 touch 后的 refreshAll 收尾，但那两行之间已插入完成日期联动 →
   //   锚点收窄为「只摘掉写回那一行」（语义等价：下拉变更不写回数据），避免因无关批次漂移而失效。
   // 【v73·记账】onChange 的写回已改为 billFieldVal 唯一出口 → 锚点同步。
   //   变异语义不变：仍然摘掉"写回 rec[k]"这一行（下拉变更不落进数据）。
   from:"    rec[k]=nv;\n    touch(rec);",
   to:"    touch(rec);",
   expect:['改选后值 = 所选主题','清空后为空串（未选择=空）']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port14.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.on('data',function(d){out+=d.toString()});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut13_'));
    const file=path.join(dir,'app.html');
    let mut=real.replace(m.from,function(){return m.to});
    if(m.also)m.also.forEach(function(x){mut=mut.replace(x.from,function(){return x.to})});
    fs.writeFileSync(file,mut,'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,6).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
