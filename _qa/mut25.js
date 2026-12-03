// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut25.js —— 【2026-10-22·侧栏成长组重排】静态变异自证
// 口径：在内存里重排 PAGES 顶层块 → 交给 data.js 静态断言集跑，顺序断言必须变红。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const ORDER_ASSERT='PAGES 顶层 id 精确序列';

// 取出 PAGES 顶层页块（每块含前导换行，到下一块起点为止）
function blockInfo(src){
  const a=src.indexOf('var PAGES=[');
  const b=src.indexOf('\n];',a);
  if(a<0||b<0)return null;
  const re=/\n\{id:'([a-z]+)',label:/g;
  const starts=[];
  let m;
  while((m=re.exec(src))){
    if(m.index>a&&m.index<b)starts.push({id:m[1],at:m.index});
  }
  const blocks=starts.map(function(x,i){
    return {id:x.id,text:src.slice(x.at,i+1<starts.length?starts[i+1].at:b)};
  });
  return {a:a,b:b,headerEnd:starts[0].at,blocks:blocks};
}
function reorder(src,fn){
  const info=blockInfo(src);
  if(!info)return src;
  const blocks=fn(info.blocks.slice());
  // 页块之间的逗号归属随位置变化：非末块补逗号，末块去逗号（否则搬移后语法错误）
  const texts=blocks.map(function(x,i){
    let t=x.text.replace(/[ \t\r\n]+$/,'');
    const last=t.charAt(t.length-1);
    if(i<blocks.length-1){if(last!==',')t+=','}
    else if(last===',')t=t.slice(0,-1);
    return t;
  });
  return src.slice(0,info.headerEnd)+texts.join('')+src.slice(info.b);
}
function moveBlock(arr,from,to){
  const x=arr.splice(from,1)[0];
  arr.splice(to,0,x);
  return arr;
}
function idx(arr,id){for(let i=0;i<arr.length;i++)if(arr[i].id===id)return i;return -1}

const mutations=[
  {n:'M1 交换 action 与 checkin（成长组前两位对调）',
   apply:function(src){return reorder(src,function(arr){
     // 【v86】checkin 页 v77 已并入 action → 改用 task（成长组前两位对调，语义不变）
     const a=idx(arr,'action'),b=idx(arr,'task');
     const t=arr[a];arr[a]=arr[b];arr[b]=t;return arr;
   })}},
  {n:'M2 把 review（校准区）移到成长组开头',
   apply:function(src){return reorder(src,function(arr){
     return moveBlock(arr,idx(arr,'review'),1);
   })}},
  {n:'M3 把 focus（番茄钟）移到 report 之后',
   apply:function(src){return reorder(src,function(arr){
     const from=idx(arr,'focus');
     const to=idx(arr,'report')+1;
     return moveBlock(arr,from,to>from?to-1:to);
   })}},
  {n:'M4 删掉成长页 level（关卡）',
   apply:function(src){return reorder(src,function(arr){
     return arr.filter(function(x){return x.id!=='level'});
   })}},
  {n:'M5 重复一个成长页 habit（习惯）',
   apply:function(src){return reorder(src,function(arr){
     const i=idx(arr,'habit');
     arr.splice(i+1,0,{id:arr[i].id,text:arr[i].text});
     return arr;
   })}},
  {n:'M6 把 home 移出首位（挪到末尾）',
   apply:function(src){return reorder(src,function(arr){
     return moveBlock(arr,0,arr.length-1);
   })}},
  {n:'M7 把 report 与 review 对调（校准区不再是组末）',
   apply:function(src){return reorder(src,function(arr){
     const a=idx(arr,'report'),b=idx(arr,'review');
     const t=arr[a];arr[a]=arr[b];arr[b]=t;return arr;
   })}},
  {n:'M8 把 task 移到 focus 之前（任务抢到第 3 位）',
   apply:function(src){return reorder(src,function(arr){
     return moveBlock(arr,idx(arr,'task'),idx(arr,'focus'));
   })}}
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
console.log('');
mutations.forEach(function(m){
  console.log('===== '+m.n+' =====');
  const mutated=m.apply(real);
  const info=blockInfo(mutated);
  if(!info||info.blocks.length<18){bad++;console.log('  [!!] 变异后 PAGES 结构异常（页数 '+(info?info.blocks.length:'null')+'）');return}
  const r=runData(mutated);
  const caught=r.fails.some(function(l){return l.indexOf(ORDER_ASSERT)>=0});
  console.log('  '+r.failLine+'  code='+r.code+(caught?'  ✅ 顺序断言已捕获':'  ❌ 顺序断言未捕获'));
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！');return}
  if(!caught){bad++;console.log('  [!!] 未命中「'+ORDER_ASSERT+'」')}
  r.fails.slice(0,3).forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())});
  console.log('');
});
console.log(bad?('===== 静态变异自证: '+bad+' 处未咬合（需加固断言）====='):('===== 静态变异自证: '+mutations.length+'/'+mutations.length+' 变异均被顺序断言捕获 ✅ ====='));
process.exit(bad?1:0);
