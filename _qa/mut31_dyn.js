// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut31_dyn.js —— 【v71 六项需求】动态变异自证（真浏览器跑 v71f.js / v71b.js）
// 每条 = 把源码改坏一处 → 交给无头 Edge 里的真实渲染/真实事件 → 看目标断言是否真的变红。
//   改不红 = 断言是假的，必须报出来（等价变异体）。
// 用法：node _qa/mut31_dyn.js
// 与 mut31.js 的分工：静态那套只看源码字符串；这套只认真实行为。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,70));
  return src.split(from).join(to);
}

const mutations=[
  { runner:'v71b.js',
    n:'D1 normalize 把 STRUCT 二级键 tasks 当 ds 名传（历史映射一次都不命中 → 静默失效）',
    apply:function(s){return rep(s,"normPrioFields(g+'/'+kk,d[g][kk]);","normPrioFields(kk,d[g][kk]);")},
    expect:['dev/tasks 第 1 条 P0 → Ⅰ 重要且紧急','level/items 条 P1 → Ⅱ 重要不紧急'] },

  { runner:'v71f.js',
    n:'D2 cmpBy 去掉 priority 的 rank 分支（退回字符串比较）',
    // ⚠️ 这条只咬得住「已知值 vs 表外值」的位次，咬不住「Ⅰ→Ⅳ 顺序」：
    //   Ⅰ/Ⅱ/Ⅲ/Ⅳ 的 Unicode 码位是 U+2160..U+2163，本来就与象限顺序一致 → 字符串比较结果相同。
    //   所以「升序 = Ⅰ Ⅱ Ⅲ Ⅳ」对这条变异是**等价断言**（它守不住 rank 分支的存在）。
    apply:function(s){return rep(s,'    if(byRank){','    if(false){')},
    expect:['升序：表外 P9 在已知四值之后、空值之前'] },

  { runner:'v71f.js',
    n:'D3 纪念日「每年」删掉「今年已过则用明年」（天数变负，倒计时变成负数）',
    apply:function(s){return rep(s,'    if(cand.getTime()<td.getTime()){','    if(false){')},
    expect:['每年 + 今年已过 → 指向明年 2027-03-01','每年 + 今年已过 → diff 不为负'] },

  { runner:'v71f.js',
    n:'D4 删掉 2-29 平年退让（new Date(y,1,29) 溢出成 3-01，差一天且错月）',
    apply:function(s){return rep(s,'if(cand.getMonth()!==mm)cand=new Date(y,mm+1,0);','/* D4 */;')},
    expect:['2-29 平年（2026）→ 退到 2026-02-28','2-29 平年 diff = 27'] },

  { runner:'v71f.js',
    n:'D5 applyNewDefaults 去掉「空值不覆盖」（默认值会推翻视图自己的 newDef 意图）',
    apply:function(s){
      return rep(s,
        'if(PRIO_DS[ds]&&s.defPrio&&PRIO_OPTS.indexOf(s.defPrio)>=0&&!d.priority)d.priority=s.defPrio;',
        'if(PRIO_DS[ds]&&s.defPrio&&PRIO_OPTS.indexOf(s.defPrio)>=0)d.priority=s.defPrio;');
    },
    expect:['空值不覆盖 newDef：priority 保留 Ⅰ'] },

  { runner:'v71f.js',
    n:'D6 设置页左导航点了不切换（ui.setTab 恒回 account）',
    apply:function(s){return rep(s,"ui.setTab=sbt.getAttribute('data-settab')||'account';","ui.setTab='account';")},
    expect:['「日期与时间」→ on 类跟着切'] },

  { runner:'v71f.js',
    n:'D7 番茄钟起止时间渲染绕过 fmtTime（setting 改了但界面不变）',
    apply:function(s){
      return rep(s,"if((f.key==='startAt'||f.key==='endAt')&&f.type!=='date'){","if(false){");
    },
    expect:['番茄钟记录页：12 制下渲染成「下午 2:30」'] },

  { runner:'v71f.js',
    n:'D8 weekStartOf 不再读 weekStartDay 设置（周口径写死周一 → 「一周从哪天起」这个设置项形同虚设）',
    apply:function(s){
      return rep(s,
        "  var w=weekStartDayCfg()==='sun'?d.getDay():(d.getDay()+6)%7;",
        "  var w=(d.getDay()+6)%7;");
    },
    expect:['weekStartDay=sun → 窗口周日→周六','本周行动过滤：sun 口径下「太阳独有」命中、「周一独有」不命中'] },

  // ===== 三条「[回归守卫]」的反向变异：把本轮三处修复**回退**掉，守卫必须变红 =====
  //   目的：证明改名后的三条不是摆设。改不红 = 守卫是假断言，必须报出来。
  { runner:'v71f.js',
    n:'R1 回退 cmpBy 未知值修复（把「不乘 rev」改回 1*rev → 降序时 P9 会翻到最前）',
    apply:function(s){
      return rep(s,'      if(kx)return 1;                     // 未知值恒排已知值之后（不乘 rev）',
                  '      if(kx)return 1*rev;                 /* R1 回退 */');
    },
    expect:['[回归守卫] 降序：表外 P9 仍应在已知四值之后'] },

  { runner:'v71f.js',
    n:'R2 回退 weekKey 周四偏移修复（sun 桶改回 ws+3=周三 → 又算出 2025-W53）',
    apply:function(s){return rep(s,"var off=(weekStartDayCfg()==='sun')?4:3;",'var off=3;   /* R2 回退 */')},
    expect:['[回归守卫] sun 口径不得产出不存在的周号'] },

  { runner:'v71f.js',
    n:'R3 回退 recordModalBody 段序修复（ordered 直接用 defaultSections 原序 → 标题又被统计段压住）',
    apply:function(s){
      return rep(s,
        '  var ordered=[];\n'
        +"  secs.forEach(function(sec){if(sec.kind!=='derived'&&sec.kind!=='links')ordered.push(sec)});\n"
        +"  secs.forEach(function(sec){if(sec.kind==='derived')ordered.push(sec)});\n"
        +"  secs.forEach(function(sec){if(sec.kind==='links')ordered.push(sec)});",
        '  var ordered=secs.slice();   /* R3 回退 */');
    },
    expect:['[回归守卫] 正文第一行就是大号标题'] }
];

const tmpRoot=path.join(os.tmpdir(),'wbqa_mut31_'+Date.now());
fs.mkdirSync(tmpRoot,{recursive:true});
const tmpdirs=[tmpRoot];

function runOne(runner,appFile){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,runner)],
      {cwd:ROOT,env:Object.assign({},process.env,{QA_APP:appFile}),stdio:['ignore','pipe','pipe']});
    let out='',err='';
    p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.stderr.on('data',function(d){err+=d});
    const t=setTimeout(function(){try{p.kill()}catch(e){}},20*60*1000);
    p.on('close',function(code){clearTimeout(t);resolve({code:code,out:out,err:err})});
  });
}
function summarize(o){
  const lines=o.split('\n').filter(function(l){return /PASS \d+ \/ FAIL \d+/.test(l)});
  return lines.length?lines[lines.length-1].trim():'(无汇总行)';
}

(async function(){
  let bad=0;
  console.log('===== 基线（未变异）两套件都应全绿 =====');
  for(const r of ['v71f.js','v71b.js']){
    const res=await runOne(r,APP);
    // v71f 有 3 条**[回归守卫]**（本轮已修复）；基线必须**全绿**——守卫若还红说明修复没生效。
    //   ⚠️ 缺陷期这里曾用「容忍 [已知缺陷] 前缀」的写法；改名后改为严格全绿，更严不更松。
    const fails=res.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    console.log('  '+r+'  exit='+res.code+'  '+summarize(res.out)+'  红='+fails.length);
    if(fails.length){bad++;fails.slice(0,3).forEach(function(l){console.log('  ↳ [!!] '+l.trim().slice(0,140))})}
  }

  for(const m of mutations){
    let mutated;
    try{mutated=m.apply(real)}catch(e){console.log('\n[!!] '+m.n+' 构造失败: '+e.message);bad++;continue}
    if(mutated===real){console.log('\n[!!] '+m.n+' 变异未生效');bad++;continue}
    const dir=path.join(tmpRoot,'m'+Math.random().toString(36).slice(2,7));
    fs.mkdirSync(dir,{recursive:true});
    const f=path.join(dir,'app.html');
    fs.writeFileSync(f,mutated,'utf8');
    const res=await runOne(m.runner,f);
    const failLines=res.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log('\n'+(res.code!==0&&caught?'[OK] ':'[!!] ')+m.n);
    console.log('  '+m.runner+'  exit='+res.code+'  '+summarize(res.out)+'  捕获 '+failLines.length+' 条');
    m.expect.forEach(function(x){
      const hit=failLines.filter(function(l){return l.indexOf(x)>=0})[0];
      console.log('  ↳ '+(hit?hit.trim().slice(0,140):'（未命中：'+x+'）'));
    });
    if(!(res.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }

  for(const d of tmpdirs){try{fs.rmSync(d,{recursive:true,force:true})}catch(e){}}
  console.log(bad
    ? ('\n===== 动态变异自证: '+bad+' 处未咬合 =====')
    : ('\n===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 条均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
