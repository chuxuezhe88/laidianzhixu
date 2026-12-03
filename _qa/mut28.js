// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut28.js —— 【2026-10-28·AI问答字段重构】静态变异自证
// 口径：在内存里改坏源码 → 交给 data.js 静态断言集跑，对应断言必须变红（且必须是预期的那几条）。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,60));
  return src.split(from).join(to);
}

const mutations=[
  {n:'S1 网页链接退回普通文本（type:url → text）',
   apply:function(src){return rep(src,"{key:'link',label:'网页链接',type:'url'","{key:'link',label:'网页链接',type:'text'")},
   expect:['qa 新增网页链接（type:url）']},

  {n:'S2 safeUrl 去掉 http(s) 白名单（等于自带 XSS 入口）',
   apply:function(src){
     return rep(src,"return /^https?:\\/\\/[^<>\"'\\s]+$/i.test(s)?s:'';","return s;");
   },
   expect:['url 白名单校验只认 http(s)']},

  {n:'S3 删掉 LABELERS.qa（表格里显示原始 id 而不是名字）',
   apply:function(src){
     return rep(src,"  qa:{topicIds:topicName,ideaIds:ideaName,collectionIds:collectionName,levelIds:levelName,taskId:devTaskName},\n","");
   },
   expect:['LABELERS.qa 解析四个 select 外键 + 关联任务']},

  {n:'S4 删掉 BACKLINKS.task 的 AI问答 边（任务详情看不到相关问答）',
   apply:function(src){
     return rep(src,"        {label:'AI问答',ds:'qa',fk:'taskId'}]","]");
   },
   expect:['BACKLINKS.task 新增 AI问答 边']},

  {n:'S5 主题字段退回多选 tags（与「模型」同型的要求被破坏）',
   apply:function(src){return rep(src,"{key:'topicIds',label:'主题',type:'select'","{key:'topicIds',label:'主题',type:'tags'")},
   expect:['qa 四个关联字段已改单值下拉']},

  {n:'S6 把「回答」字段加回来（用户要求删除的字段复活）',
   apply:function(src){
     return rep(src,"  {key:'link',label:'网页链接'","  {key:'body',label:'回答',type:'textarea',placeholder:'回答内容 / 记录'},\n  {key:'link',label:'网页链接'");
   },
   expect:['qa 已删除「回答」字段']},

  {n:'S7 linkHTML 去掉 rel=noopener noreferrer（新窗口可反向操作原页）',
   apply:function(src){return rep(src,'target="_blank" rel="noopener noreferrer"','target="_blank"')},
   expect:['url 锚点带 noopener noreferrer']},

  {n:'S8 删掉表格单元格的 url 分支（表格里链接退化成纯文本）',
   apply:function(src){return rep(src,"  if(f.type==='url')return linkHTML(v,true);\n","")},
   expect:['表格单元格渲染 url']}
];

function runData(mutated){
  const logs=[];
  const origLog=console.log,origExit=process.exit,origReadSync=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){
    if(String(p)===APP)return mutated;
    return origReadSync.apply(fs,arguments);
  };
  try{
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  }catch(e){
    if(!e||!e.__exit)code='THROW:'+(e&&e.message);
  }finally{
    fs.readFileSync=origReadSync;
    console.log=origLog;
    process.exit=origExit;
  }
  const failLine=(logs.filter(function(l){return l.indexOf('结果:')>=0}).pop())||'(无汇总行)';
  const fails=logs.filter(function(l){return l.indexOf('[FAIL]')>=0});
  return {code:code,failLine:failLine,fails:fails};
}

let bad=0;
console.log('===== 基线（未变异）应全绿 =====');
(function(){
  const r=runData(real);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
})();

for(const m of mutations){
  console.log('\n===== '+m.n+' =====');
  let mutated;
  try{mutated=m.apply(real)}catch(e){console.log('  [!!] 变异构造失败: '+e.message);bad++;continue}
  if(mutated===real){console.log('  [!!] 变异未生效（源码未变化）');bad++;continue}
  const r=runData(mutated);
  const caught=m.expect.every(function(x){return r.fails.some(function(l){return l.indexOf(x)>=0})});
  console.log('  '+r.failLine+'  code='+r.code+(r.code!==0&&caught?'  ✅ 目标断言已捕获':'  [!!] 未捕获'));
  r.fails.slice(0,4).forEach(function(l){console.log('  ↳ '+l.trim().slice(0,150))});
  if(!(r.code!==0&&caught))bad++;
}
console.log(bad?('\n===== 静态变异自证: '+bad+' 处未咬合 ====='):('\n===== 静态变异自证: '+mutations.length+'/'+mutations.length+' 变异均被目标断言捕获 ✅ ====='));
process.exit(bad?1:0);
