// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut10.js —— 2026-10-13（外观三选项 / 删热量 / 看板与时间线）新增断言的**变异自证**（静态·进程内）
// 手法：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  // 【2026-10-15】外观默认＝流光玻璃：M1/M2/M3 按两态重构（旧三态锚点已不复存在）
  {n:'M4 TASK_NEXT 推进链写错（直接跳已完成）',
   from:"var TASK_NEXT={'待开始':'进行中','进行中':'已完成'};",
   to:"var TASK_NEXT={'待开始':'已完成'};"},
  {n:'M5 boardHTML 的 advance task 分支被删',
   from:"      // 【2026-10-13】任务看板：status 直接是中文值，推进链见 TASK_NEXT（链末端无 next → 不渲染按钮）\n      else if(view.advance==='task'){next=TASK_NEXT[r.status||'待开始']||''}\n",
   to:""},
  {n:'M6 时间线空值排序翻转（空在前）',
   from:"if(!av&&!bv)return 0;if(!av)return 1;if(!bv)return -1;",
   to:"if(!av&&!bv)return 0;if(!av)return -1;if(!bv)return 1;"},
  {n:'M7 时间线行高亮 rowSel 被删',
   from:"h+='<div class=\"nt-li'+rowSel(ds,r.id)+'\" data-open=\"1\" data-ds=\"'+ds+'\" data-id=\"'+r.id+'\">'",
   to:"h+='<div class=\"nt-li\" data-open=\"1\" data-ds=\"'+ds+'\" data-id=\"'+r.id+'\">'"},
  {n:'M8 cardMeta 的 task 分支被删（看板卡片无元信息）',
   from:"  }else if(ds==='task'){\n    // 【2026-10-13 任务看板】卡片元信息：关卡名 / 截止（逾期红·今天蓝）/ 优先级\n    if(r.levelId)h+='<span class=\"pill blue\">'+esc(levelName(r.levelId)||'未命名')+'</span>';\n    if(r.due){var dc=dueClass('task','due',r);h+='<span class=\"pill'+(dc?(' '+dc):'')+'\">'+esc(cd(r.due))+'</span>'}\n    if(r.priority)h+='<span class=\"pill purple\">'+esc(String(r.priority))+'</span>';\n  }",
   to:"  }"},
  {n:'M9 savetarget 动作复活（热量目标入口回归）',
   from:"if(a==='savename'){data.settings.name=(($('#setName')||{}).value||'').trim()||APP_NAME;scheduleSave();refreshAll();toast('名称已保存');return}",
   to:"if(a==='savename'){data.settings.name=(($('#setName')||{}).value||'').trim()||APP_NAME;scheduleSave();refreshAll();toast('名称已保存');return}\n    if(a==='savetarget'){return}"},
  {n:'M10 normalize settings 回退 Object.assign（残留键不被清）',
   from:"  d.settings={};\n  Object.keys(b.settings).forEach(function(k){\n    d.settings[k]=(o.settings&&o.settings[k]!=null)?o.settings[k]:b.settings[k];\n  });",
   to:"  d.settings=Object.assign({},b.settings,o.settings||{});"},
  {n:'M11 时间线空态文案回退结局专用（通用分支退化）',
   from:"if(!rows.length)return '<div class=\"empty\">'+emptyText(view,'还没有'+(SCHEMA[ds]?SCHEMA[ds].label:'内容')+'，点右上角「新建」添加。')+'</div>';",
   to:"if(!rows.length)return '<div class=\"empty\">'+emptyText(view,'还没有结局，点右上角「新建」添加。')+'</div>';"},
  {n:'M12 .row 回裸（撞 tr 隐患复活）',
   from:"div.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
   to:".row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}"},
  {n:'M13 表格行复位被删（双保险只剩单保险）',
   from:".nt-tbl tr.row{cursor:pointer}\n/* 【2026-10-13 修复】防御复位：表格行永远 table-row——第二个保险，防任何同名工具类再次把 tr 覆盖成 flex */\n.nt-tbl tr.row{display:table-row}",
   to:".nt-tbl tr.row{cursor:pointer}"},
  {n:'M14 滚动容器 CSS 被删（列多时溢出卡外）',
   from:".nt-tblwrap{overflow-x:auto}",
   to:".nt-tblwrap{}"},];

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
  if(real.indexOf(m.from)<0){console.log('  [!!] 源串找不到（锚点漂移）');bad++;continue}
  const mutated=real.split(m.from).join(m.to);
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code+(r.code!==0?'  ✅ 已捕获':'  [!!] 未捕获'));
  r.fails.slice(0,3).forEach(function(l){console.log('  ↳ '+l.trim().slice(0,150))});
  if(r.code===0)bad++;
}
console.log(bad?('\n===== 变异自证: '+bad+' 处未咬合 ====='):('\n===== 变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
process.exit(bad?1:0);
