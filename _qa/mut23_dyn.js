// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut23_dyn.js —— 【2026-10-21·仪表盘 5 视图】的**动态变异自证**（16 条）
// 每条变异把主文件写一份临时副本（QA_APP 指过去）交给 port23 实跑，断言必须变红且**命中预期断言名**。
// 主文件零改动；临时副本用完即删。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  // ---- 今日行动：截止日文案 / 颜色 ----
  {n:'D1 今日行动截止日文案错误（cd → 原样日期，不再出「逾期 N 天/今天/N 天后」）',
   from:"esc(mmdd(a.dueDate))+' · '+esc(cd(a.dueDate))+'</span>')",
   to:"esc(mmdd(a.dueDate))+' · '+esc(a.dueDate)+'</span>')",
   expect:['逾期行显示「MM-DD · 逾期 3 天」']},
  {n:'D2 今日行动截止日颜色失效（dueClass 恒空 → 逾期不标红、今天不标蓝）',
   from:"var adc=dueClass('action','dueDate',a);",
   to:"var adc='';",
   expect:['逾期行截止 pill 为红色']},
  // ---- 本周行动：过滤 off-by-one / 含已完成 / 漏周日 ----
  {n:'D3 本周区间上界 6→7（off-by-one：下周一混进本周）',
   from:"r.dueDate<=addDays(weekStart(),6)",
   to:"r.dueDate<=addDays(weekStart(),7)",
   expect:['计数「本周行动 · 4」（M1/M2/T1/T2）','标题计数 = 实际渲染行数（7 天分组不漏行）']},
  {n:'D4 weekActionFilter 不排除已关闭（已完成混进本周）',
   from:"if(isClosed(r)||isPaused(r))return false;",
   to:"if(isPaused(r))return false;",
   expect:['weekActionFilter：已完成不命中','已完成那条不在视图里']},
  {n:'D5 weekActionsHTML 7 天循环漏周日（i<6）',
   from:"  for(i=0;i<7;i++){\n    var d=addDays(ws,i);",
   to:"  for(i=0;i<6;i++){\n    var d=addDays(ws,i);",
   expect:['日分组恰 3 个','那条在视图里']},
  // 【2026-10-28 修补】空态在筛选条上线后改为走 emptyText(view,'本周没有到期的行动。')，
  //   原锚点（整行 return h+'<div class="empty">本周没有到期的行动。</div>'）已漂移。
  //   变异意图不变：让 0 行时**只剩标题、不渲染空态块**。
  {n:'D6 本周行动空态缺失（0 行时只留标题）',
   from:"  if(!rows.length)return h+'<div class=\"empty\">'+emptyText(view,'本周没有到期的行动。')+'</div>';",
   to:"  if(!rows.length)return h;",
   expect:['空态文案「本周没有到期的行动」']},
  // ---- 今日打卡：勾选不落日志 / 已打卡行给回勾选框 ----
  {n:'D7 今日打卡勾选不建日志（onChange 的 checkin 分支直接 return）',
   from:"if(chk==='checkin'){checkinHabit(el.getAttribute('data-id'));return}",
   to:"if(chk==='checkin'){return}",
   expect:['勾选后日志 +1（2 → 3）']},
  {n:'D8 已打卡行也给勾选框（可「重复打卡」的假入口）',
   from:"      +chipHTML('已打卡','ok',{icon:'check'})",
   to:"      +'<input type=\"checkbox\" data-chk=\"checkin\" data-id=\"'+hb.id+'\">'\n      +chipHTML('已打卡','ok',{icon:'check'})",
   expect:['已打卡行无 checkbox']},
  // ---- 本周习惯：少一列 / 墓碑计入 / 今天不高亮 / 完成率错 ----
  {n:'D9 本周习惯矩阵只画 6 列（days 循环 7→6）',
   from:"for(i=0;i<7;i++)days.push(addDays(ws,i));",
   to:"for(i=0;i<6;i++)days.push(addDays(ws,i));",
   expect:['表头 9 列 = 习惯 + 一..日 + 本周']},
  {n:'D10 hasLogOn 不过滤墓碑（已删打卡仍画绿点/计入 N/7）',
   from:"if(!isGone(l)&&l.habitId===habitId&&l.date===date)has=true",
   to:"if(l.habitId===habitId&&l.date===date)has=true",
   expect:['hasLogOn 跳过墓碑（hb2 只有墓碑日志 → false）','hb1 墓碑日志（非今天列）不画绿点']},
  {n:'D11 本周习惯今天列不高亮（th 去掉 bluebg）',
   from:"h+='<th style=\"text-align:center'+(today?';background:var(--bluebg)':'')+'\">'",
   to:"h+='<th style=\"text-align:center\">'",
   expect:['今天列表头有 bluebg 高亮']},
  {n:'D12 本周习惯完成率公式改错（分母丢习惯数）',
   from:"var rate=Math.round(total/(habits.length*7)*100);",
   to:"var rate=Math.round(total/7*100);",
   expect:['底部「本周共打卡 3 次 · 完成率 21%」']},
  {n:'D14 仪表盘今日行动排序改降序（逾期排最后，与行动页不再一致）',
   from:"sortFn:function(a,b){var x=a.dueDate||'9999',y=b.dueDate||'9999';return x<y?-1:(x>y?1:0)},",
   to:"sortFn:function(a,b){var x=a.dueDate||'9999',y=b.dueDate||'9999';return x<y?1:(x>y?-1:0)},",
   expect:['今日行动默认按截止日升序：逾期 → 今天 → 未来 → 无日期最后',
           '仪表盘默认顺序 = 昨天 → 今天 → 明天 → 无日期']},
  // 【v86 退役】D15：行动页 acttoday 在 v85 已删除（今日行动只剩仪表盘一处），
  //   变异对象不存在。默认排序由 D13/D14 与 port23 的 orderOk 守。
  // {n:'D15 行动页 acttoday 丢默认排序（该页退回 DATE_F 默认，顺序不再与仪表盘一致）',
  //  from:"    // 【2026-10-21】默认排序：截止日升序（逾期最早 → 今天 → 未来 → 无日期最后），与仪表盘同视图型保持同一顺序。\n    //   ⚠️ 只做默认值：VCFG 显式排序仍由 rowsOf 优先覆盖。\n    sortFn:function(a,b){var x=a.dueDate||'9999',y=b.dueDate||'9999';return x<y?-1:(x>y?1:0)},\n",
  //  to:"",
  //  expect:['行动页默认顺序 = 昨天 → 今天 → 明天 → 无日期']},
  {n:'D16 rowsOf 丢掉 VCFG 排序分支（用户显式排序被 view.sortFn 吞掉）',
   from:"  if(vc&&vc.sortBy)rows.sort(cmpBy(view.ds,vc.sortBy,vc.sortDir));\n  else if(view.sortFn)rows.sort(view.sortFn);",
   to:"  if(view.sortFn)rows.sort(view.sortFn);",
   expect:['VCFG 显式降序覆盖 sortFn（仪表盘）= 明天 → 今天 → 昨天 → 无日期',
           'VCFG 显式降序覆盖 sortFn（行动页）= 明天 → 今天 → 昨天 → 无日期']},
  {n:'D13 streakOf 不过滤墓碑（未打卡行仍显示「连续 N 天」，与 hasLogOn 矛盾）',
   from:"if(!isGone(l)&&l.habitId===habitId&&l.date)set[l.date]=true",
   to:"if(l.habitId===habitId&&l.date)set[l.date]=true",
   expect:['仅有墓碑日志时 streakOf = 0','未打卡行文案 = 「连续 0 天」（不再出现「未打卡 + 连续 N 天」矛盾）']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port23.js')],
      {env:Object.assign({},process.env,{QA_APP:file,RAW:''}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut23_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,real.replace(m.from,function(){return m.to}),'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const hit=m.expect.filter(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    const missed=m.expect.filter(function(x){return hit.indexOf(x)<0});
    const ok=(r.code!==0&&missed.length===0);
    console.log((ok?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,5).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!ok){
      bad++;
      if(missed.length)console.log('  [!!] 未命中预期断言: '+missed.join(' / '));
    }
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 =====')
                 :('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
