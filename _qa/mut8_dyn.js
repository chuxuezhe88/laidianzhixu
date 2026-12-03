// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut8_dyn.js —— 主题标签体系的**动态变异自证**（变异副本交给 port8 实跑，断言必须变红）
// 【2026-10-16】task/action 卸载主题后重构：变异方向反转为「复活/破坏通用件」——
//   复活类由 port8 的卸载守卫（③）抓，通用件破坏类由 port8 的活体覆盖（①②）抓。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 linkMatch 数组分支失效（多值语义破坏）',
   from:"  if(Object.prototype.toString.call(v)==='[object Array]')return v.indexOf(id)>=0;",
   to:"  if(Object.prototype.toString.call(v)==='[object Array]')return v===id;",
   expect:['★ 多值命中：同一笔记在第二个主题的反链里也出现','笔记组内列出挂着该主题的笔记']},
  {n:'D2 主题芯片点击被短路（挂载失效）',
   // ⚠️ 不能只删「写回」——tarr 是 rec[tkey] 的引用，push/splice 本就生效、写回是自赋值。
   //   要真正破坏挂载，必须短路交互本体（点击后 tarr 不动）。
   from:"      var tarr=isArr(rec[tkey])?rec[tkey]:[];\n      var ix=tarr.indexOf(tid);\n      if(ix>=0)tarr.splice(ix,1);else tarr.push(tid);\n",
   to:"      var tarr=isArr(rec[tkey])?rec[tkey]:[];\n      if(tarr)return;\n",
   expect:['点击后记录挂上主题','点击后芯片为 on']},
  {n:'D3 task.topicIds 复活（任务又能挂主题）',
   from:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},",
   to:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},\n  {key:'topicIds',label:'主题',type:'tags',options:function(){return topicOpts()}},",
   expect:['任务编辑器不再有主题芯片']},
  {n:'D4 BACKLINKS.topic 复活「任务」边（反链多一组 + 子标签多一个）',
   from:"{label:'AI问答',ds:'qa',fk:'topicIds'}],",
   to:"{label:'AI问答',ds:'qa',fk:'topicIds'},\n         {label:'任务',ds:'task',fk:'topicIds'}],",
   expect:['[2026-10-16] 子标签条已无「任务」']},
  {n:'D5 任务页完整回退（复活「全部主题」sel + 同时复活 topicIds 字段）',
   // 【2026-10-28】kind 项 opts 已改为并集 kindFilterOpts（池 ∪ 历史自由值）→ 源串同步更新，
   //   变异语义不变：多出 topicIds 过滤项必须被「任务页过滤条恰 2 条 / 无主题过滤条」捕获。
   from:"       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}],",
   to:"       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}},\n       {key:'topicIds',label:'全部主题',opts:function(){return topicOpts()}}],",
   also:[{from:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},",
          to:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},\n  {key:'topicIds',label:'主题',type:'tags',options:function(){return topicOpts()}},"}],
   expect:['任务页过滤条恰 2 条（levelId/kind）','任务页无「主题」过滤条']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port8.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut8_'));
    const file=path.join(dir,'app.html');
    let mut=real.replace(m.from,function(){return m.to});
    // 【2026-10-16】also：多段联动变异（如「复活 sel + 同时复活字段」——否则被字段闸门挡住，
    //   那是**合规组合**、不该变红；只有完整回退才该被守卫抓到）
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
