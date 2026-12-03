// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut23.js —— 【2026-10-21·仪表盘 5 视图】静态断言的**变异自证**（进程内，18 条）
// 手法同 mut20/mut21/mut22：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条**具名**断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  // ---- 今日行动截止日 pill ----
  {n:'S1 今日行动删掉截止日 pill（有日期只剩空白，MM-DD · cd 丢失）',
   from:"      +(a.dueDate\n        ?('<span class=\"pill'+(adc?(' '+adc):'')+'\">'+esc(mmdd(a.dueDate))+' · '+esc(cd(a.dueDate))+'</span>')\n        :'<span class=\"meta\">截止未定</span>')",
   to:"      +''",
   expect:['今日行动有日期 → 「MM-DD · cd()」pill']},
  {n:'S2 今日行动无日期改成 pill（「截止未定」被当成状态徽标）',
   from:"        :'<span class=\"meta\">截止未定</span>')",
   to:"        :'<span class=\"pill\">截止未定</span>')",
   expect:['今日行动无日期 → muted「截止未定」（不用 pill）']},
  // ---- weekActionFilter 区间 / 关闭口径 ----
  {n:'S3 weekActionFilter 上界 6→7（本周区间 off-by-one，多收下周一）',
   from:"r.dueDate<=addDays(weekStart(),6)",
   to:"r.dueDate<=addDays(weekStart(),7)",
   expect:['weekActionFilter 上界 = addDays(weekStart(),6)（含周日）','[反向] 上界不得扩到 7 天（off-by-one）']},
  {n:'S4 weekActionFilter 不排除已关闭（已完成/放弃混进本周）',
   from:"if(isClosed(r)||isPaused(r))return false;",
   to:"if(isPaused(r))return false;",
   expect:['weekActionFilter 排除已关闭/暂停（isClosed||isPaused）']},
  {n:'S5 weekActionFilter 不排除暂停（暂停也被当成本周该做）',
   from:"if(isClosed(r)||isPaused(r))return false;",
   to:"if(isClosed(r))return false;",
   expect:['weekActionFilter 排除已关闭/暂停（isClosed||isPaused）']},
  {n:'S6 weekActionFilter 去掉 dueDate 必填（无日期行动混进本周）',
   from:"return !!r.dueDate && r.dueDate>=weekStart()",
   to:"return r.dueDate>=weekStart()",
   expect:['weekActionFilter 必须有 dueDate（无日期不进本周）']},
  // ---- 今日打卡：计数分支反转 ----
  {n:'S7 今日打卡计数反转（把「未打」计入已打 / 已打不计）',
   from:"if(hasLogOn(hb.id,t)){done++;yes.push(hb)}else un.push(hb);",
   to:"if(hasLogOn(hb.id,t)){yes.push(hb)}else{done++;un.push(hb)}",
   expect:['已打计数由 hasLogOn 为真的分支累加（未打分支不得计数）']},
  // ---- 本周习惯：列数 / 完成率 ----
  {n:'S8 本周习惯只画 6 列（days 循环 7→6）',
   from:"for(i=0;i<7;i++)days.push(addDays(ws,i));",
   to:"for(i=0;i<6;i++)days.push(addDays(ws,i));",
   expect:['7 天由 weekStart 起逐日生成']},
  {n:'S9 本周习惯完成率公式改错（分母丢掉习惯数）',
   from:"var rate=Math.round(total/(habits.length*7)*100);",
   to:"var rate=Math.round(total/7*100);",
   expect:['完成率 = round(total/(习惯数×7)×100)']},
  // ---- hasLogOn 墓碑 ----
  {n:'S10 hasLogOn 不过滤墓碑（已删打卡仍算已打卡）',
   from:"if(!isGone(l)&&l.habitId===habitId&&l.date===date)has=true",
   to:"if(l.habitId===habitId&&l.date===date)has=true",
   expect:['hasLogOn 跳过墓碑（!isGone(l)）']},
  // ---- 视图表：复活 / 抢归属 / 丢 ds ----
  {n:'S11 nearlv 视图复活（原「临近目标日」重新挂回 home）',
   from:"  {key:'weekact',label:'本周行动'",
   to:"  {key:'nearlv',label:'临近目标日',type:'nearLevel',ds:'level'},\n  {key:'weekact',label:'本周行动'",
   expect:['仪表盘已无「临近目标日」视图','全站无 nearlv 键（视图已删）']},
  {n:'S12 weekact 改挂 habitlog（抢打卡归属页）',
   from:"{key:'weekact',label:'本周行动',type:'weekAction',ds:'action'",
   to:"{key:'weekact',label:'本周行动',type:'weekAction',ds:'habitlog'",
   expect:['home 第 3 个视图 weekact（type weekAction · ds action · filter=weekActionFilter）']},
  {n:'S13 todaycheck 挂 ds（只读聚合视图抢走 habitlog 归属页）',
   from:"{key:'todaycheck',label:'今日打卡',type:'todayCheckin'}",
   to:"{key:'todaycheck',label:'今日打卡',type:'todayCheckin',ds:'habitlog'}",
   expect:['home 第 4 个视图 todaycheck（type todayCheckin · 无 ds）',
           'home 后两个视图（todaycheck/weekhabit）无 ds（不抢归属页）']},
  {n:'S14 weekActionsHTML 漏周日（7 天循环 7→6）',
   from:"  for(i=0;i<7;i++){\n    var d=addDays(ws,i);",
   to:"  for(i=0;i<6;i++){\n    var d=addDays(ws,i);",
   expect:['7 天循环（周一 → 周日，i<7）']},
  {n:'S17 仪表盘 acttoday 丢默认排序（只剩行动页那处，两处不再一致）',
   from:"    // 【2026-10-21】默认排序：截止日升序（逾期最早 → 今天 → 未来 → 无日期最后）。\n    //   ⚠️ 只做默认值：rowsOf 里 VCFG 的 sortBy 分支先于 view.sortFn，用户显式选排序仍覆盖本处。\n    sortFn:function(a,b){var x=a.dueDate||'9999',y=b.dueDate||'9999';return x<y?-1:(x>y?1:0)},\n",
   to:"",
   expect:['[v85] acttoday 默认排序只剩仪表盘一处（行动页视图已并入标准表格）']},
  // 【v86 退役】S18「行动页 acttoday 丢默认排序」：v85 已把行动页的 acttoday 删掉
  //   （今日行动由「表格 + 筛选」替代，见 data.js 的「acttoday 只剩仪表盘一处」）。
  //   变异对象不存在 → 该条永久退役，不保留空跑。
  //   原覆盖（同一视图型两处排序一致）随之失去意义：现在只有一处，一致性自动成立。
  // {n:'S18 行动页 acttoday 丢默认排序（只剩仪表盘那处）',
  //  from:"…", to:"", expect:[…] },
  {n:'S16 streakOf 不过滤墓碑（已删打卡仍计入「连续 N 天」）',
   from:"if(!isGone(l)&&l.habitId===habitId&&l.date)set[l.date]=true",
   to:"if(l.habitId===habitId&&l.date)set[l.date]=true",
   expect:['streakOf 跳过墓碑（!isGone(l) 且必须有 date）','[反向] streakOf 不得退回「裸条件」形态（墓碑会重新计入连续天数）']},
  {n:'S15 nearLevelHTML 复活（删掉的渲染器重新出现）',
   from:"function weekActionsHTML(view){",
   to:"function nearLevelHTML(){return ''}\nfunction weekActionsHTML(view){",
   expect:['nearLevelHTML 渲染器已删（不得复活）']}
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
  if(real.indexOf(m.from)<0){bad++;console.log('  [!!] 变异源串找不到（主文件已变，无法变异）');return}
  const mutated=real.replace(m.from,function(){return m.to});
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code);
  const hit=m.expect.filter(function(x){return r.fails.some(function(l){return l.indexOf(x)>=0})});
  const missed=m.expect.filter(function(x){return hit.indexOf(x)<0});
  if(r.code===0||r.code===null){
    bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！');
  }else if(missed.length){
    bad++;console.log('  [!!] 未命中预期断言: '+missed.join(' / '));
    r.fails.forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())});
  }else{
    console.log('  [OK] 命中预期断言 '+hit.length+' 条');
    r.fails.slice(0,4).forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())});
  }
  console.log('');
});
console.log(bad?('===== 静态变异自证: '+bad+' 处未咬合（需加固断言）=====')
              :('===== 静态变异自证: '+mutations.length+'/'+mutations.length+' 变异均被断言捕获 ✅ ====='));
process.exit(bad?1:0);
