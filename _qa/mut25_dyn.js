// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut25_dyn.js —— 【2026-10-22·侧栏成长组重排】动态变异自证
// 口径：变异副本交给 port25 实跑（QA_APP 指向副本，不动主文件），对应顺序断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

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
  {n:'D1 交换 action 与 task（成长组前两位对调；checkin 已并入 action）',
   apply:function(src){return reorder(src,function(arr){
     const a=idx(arr,'action'),b=idx(arr,'task');
     const t=arr[a];arr[a]=arr[b];arr[b]=t;return arr;
   })},
   expect:['data-page 序列精确 = PAGES_TOP','成长组 8 页 id 顺序精确']},
  // 【v86 退役】D2：review 的 group 已置空（入口在设置页），侧栏里没有这一项 →
  //   把它移到成长组开头不会改变 DOM 序列，变异不可观测。侧栏顺序覆盖保留在 D1/D3/D6/D8。

  // {n:'D2 把 review（校准区）移到成长组开头',
  //  apply:function(src){return reorder(src,function(arr){
  //    return moveBlock(arr,idx(arr,'review'),1);
  //  })},
  //  expect:['data-page 序列精确 = PAGES_TOP','成长组 8 页 id 顺序精确']},

  {n:'D3 把 focus（番茄钟）移到 report 之后',
   apply:function(src){return reorder(src,function(arr){
     const from=idx(arr,'focus');
     const to=idx(arr,'report')+1;
     return moveBlock(arr,from,to>from?to-1:to);
   })},
   expect:['data-page 序列精确 = PAGES_TOP','成长组 8 页 id 顺序精确']},
  {n:'D4 删掉成长页 level（关卡）',
   apply:function(src){return reorder(src,function(arr){
     return arr.filter(function(x){return x.id!=='level'});
   })},
   // 【v73·记账】20 → 21（生活/记账）→ 目标断言名同步
   expect:['nav-link 共 21 个','data-page 序列精确 = PAGES_TOP']},
  {n:'D5 重复一个成长页 habit（习惯）',
   apply:function(src){return reorder(src,function(arr){
     const i=idx(arr,'habit');
     arr.splice(i+1,0,{id:arr[i].id,text:arr[i].text});
     return arr;
   })},
   expect:['nav-link 共 21 个','data-page 序列精确 = PAGES_TOP']},
  {n:'D6 把 home 移出首位（挪到末尾）',
   apply:function(src){return reorder(src,function(arr){
     return moveBlock(arr,0,arr.length-1);
   })},
   expect:['DOM 可见页顺序 = api.PAGES 顺序','pageForDs(action) = home/acttoday']},
  // 【v86 退役】D7：同 D2 —— review 无侧栏入口，与 report 对调不改变 DOM 序列。

  // {n:'D7 把 report 与 review 对调（校准区不再是组末）',
  //  apply:function(src){return reorder(src,function(arr){
  //    const a=idx(arr,'report'),b=idx(arr,'review');
  //    const t=arr[a];arr[a]=arr[b];arr[b]=t;return arr;
  //  })},
  //  expect:['成长组 8 页 id 顺序精确']},

  {n:'D8 把 task 移到 focus 之前（任务抢到第 3 位）',
   apply:function(src){return reorder(src,function(arr){
     return moveBlock(arr,idx(arr,'task'),idx(arr,'focus'));
   })},
   expect:['成长组 8 页 id 顺序精确','成长组 8 个 label']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port25.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  console.log('===== 基线（未变异）应全绿 =====');
  const base=await runOne(APP);
  const baseP=base.out.match(/PASS (\d+) \/ FAIL (\d+)/);
  console.log('  exit='+base.code+'  '+(baseP?('PASS '+baseP[1]+' / FAIL '+baseP[2]):'(无汇总)'));
  if(base.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
  for(const m of mutations){
    const mutated=m.apply(real);
    const info=blockInfo(mutated);
    if(!info||info.blocks.length<18){console.log('[!!] 变异后 PAGES 结构异常: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut25_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,mutated,'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,4).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
