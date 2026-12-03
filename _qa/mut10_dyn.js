// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut10_dyn.js —— 2026-10-13 批次的**动态变异自证**：变异副本（临时文件）交给 port10 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  // 【2026-10-15】外观默认＝流光玻璃：D1/D4/D5 按两态重构（旧三态锚点已不复存在）
  {n:'D2 TASK_NEXT 推进链写错（直接跳已完成）',
   from:"var TASK_NEXT={'待开始':'进行中','进行中':'已完成'};",
   to:"var TASK_NEXT={'待开始':'已完成'};",
   expect:['推进按钮存在且文案 = 推进到进行中','点推进 → 状态 = 进行中','按钮更新为「推进到已完成」']},
  {n:'D3 时间线空值排序翻转（空在前）',
   from:"if(!av&&!bv)return 0;if(!av)return 1;if(!bv)return -1;",
   to:"if(!av&&!bv)return 0;if(!av)return -1;if(!bv)return 1;",
   expect:['排序：早 → 晚 → 无日期（空最后）']},
  {n:'D6 表格行双保险被全拆（.row 回裸 + 复位删）',
   from:"div.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
   to:".row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
   also:[{from:".nt-tbl tr.row{cursor:pointer}\n/* 【2026-10-13 修复】防御复位：表格行永远 table-row——第二个保险，防任何同名工具类再次把 tr 覆盖成 flex */\n.nt-tbl tr.row{display:table-row}",
          to:".nt-tbl tr.row{cursor:pointer}"}],
   expect:['tr 保持 table-row','同行前两格 y 相同（横向对齐）']},
  {n:'D7 滚动容器 CSS 被删（列多时溢出卡外）',
   from:".nt-tblwrap{overflow-x:auto}",
   to:".nt-tblwrap{}",
   expect:['表格带滚动容器且 overflow=auto']},
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port10.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut10_'));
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
