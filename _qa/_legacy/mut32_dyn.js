// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut32_dyn.js —— 【v72 五形态 + 筛选放开 + 按钮对调】动态变异自证（跑 v72.js，真浏览器）
// 每条变异 = 把源码改坏一处 → 交给真实无头 Edge 跑 v72.js → 看目标断言是否真的变红。
//   改不红 = 断言是假的 / 等价变异体，必须报出来。
// 与 mut32.js（静态、跑 data.js）的分工：静态那套只看源码字符串，验不出「行为」；这套只跑真浏览器。
// 用法：node _qa/mut32_dyn.js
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
  { n:'D1 vmodeOf 不再校验值域（脏值透传 → viewBodyHTML 进 modeHTML 拿到不认识的值）',
    apply:function(src){return rep(src,"  return (VMODES.indexOf(m)>=0)?m:'auto';","  return m||'auto';")},
    expect:['脏值 → vmodeOf 回落 auto'] },

  { n:'D2 viewBodyHTML 的形态分支被删（切了形态但页面纹丝不动 = 假控件）',
    apply:function(src){return rep(src,
      "  var mode=vmodeOf(v); if(mode!=='auto')return modeHTML(v,mode);\n",'')},
    expect:['home/acttoday 切表格后自身渲染出 table.nt-tbl'] },

  { n:'D3 形态键退化成单键 view.key（5 个 board 视图互相联动）',
    apply:function(src){return rep(src,'function vmodeKey(view){return vfilterKey(view)}',
      'function vmodeKey(view){return view?String(view.key):""}')},
    expect:['ui.vmode 只有一个键且是复合串 home/acttoday'] },

  { n:'D4 modeBarHTML 去掉 focus 抑制（计时界面长出形态条 → 用户以为计时中断会重开）',
    apply:function(src){return rep(src,
      "function vmodeAllowed(view){\n  if(!view||!view.ds||!view.key)return false;\n  if(view.type==='focus')return false;\n  return true;\n}",
      "function vmodeAllowed(view){\n  if(!view||!view.ds||!view.key)return false;\n  return true;\n}")},
    expect:['focus 计时器不参与任何形态（vmodeAllowed=false）'] },

  { n:'D5 emptyText 不再区分「有筛选」（筛空时谎报「还没有内容」，像数据丢了）',
    apply:function(src){return rep(src,
      '  var f=!!(view&&vfilterAllowed(view)&&vfilterCount(view)>0);',
      '  var f=false;')},
    expect:['筛到 0 条：文案逐字 ='] },

  { n:'D6 页头/卡片头按钮对调被回退（页头直达、卡片头弹面板）',
    apply:function(src){
      var s1=rep(src,"  return '<button class=\"nt-new\" data-act=\"quick\">'+ic('plus')+' 快速新增</button>';",
        "  return '<button class=\"nt-new\" data-act=\"new\" data-ds=\"level\">'+ic('plus')+' 新建关卡</button>';");
      return rep(s1,"  return '<button class=\"nt-tb\" data-act=\"new\" data-ds=\"'+ds+'\">'+ic('plus')+' 新建'+esc(label)+'</button>';",
        "  return '<button class=\"nt-tb\" data-act=\"quick\">'+ic('plus')+' 快速新增</button>';");
    },
    expect:['51 视图页头按钮恒为 nt-new'] },

  { n:'D7 setVmode 的 auto 改成存魔法值（ui.vmode 里堆 '+"'auto'"+' 键，且不删键）',
    apply:function(src){return rep(src,"  if(m==='auto')delete ui.vmode[k];              // ③ 'auto' = 删键（不存魔法值，与 setVcfg 同风格）\n  else ui.vmode[k]=m;",
      "  ui.vmode[k]=m;")},
    expect:["setVmode 'auto' = 删键（不存魔法值）"] },

  { n:'D8 画廊复用 .mcards 类名（卡片数对不上 / 指标卡语义被污染）',
    apply:function(src){return rep(src,"h+='<div class=\"nt-gl\">';","h+='<div class=\"mcards\">';")},
    expect:['画廊：'] },

  // 【team-lead 点名】档位派生维度的**行为**侧变异：静态断言之外再咬一次真实筛选结果
  { n:'D9 删掉 applyViewFilter 的 tier 分支（筛「D 档」变成 0 条 —— 派生维度静默失效）',
    apply:function(src){return rep(src,
      "      }else if(k==='tier'){\n        // 档位：派生判定，唯一口径 qualRank(qualValue(rec))，与属性面板显示的档位同源\n        if(qualRank(qualValue(r))!==v)return false;\n",
      '')},
    expect:['筛「D 档」→ 只剩该档'] }
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'v72.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');p.stdout.on('data',function(d){out+=d});
    p.stderr.setEncoding('utf8');p.stderr.on('data',function(d){out+=d});
    const t=setTimeout(function(){try{p.kill()}catch(e){}},10*60*1000);
    p.on('close',function(code){clearTimeout(t);resolve({code:code,out:out})});
  });
}
function summarize(out){
  const m=out.match(/PASS (\d+) \/ FAIL (\d+)/);
  return m?('PASS '+m[1]+' / FAIL '+m[2]):'(无汇总行)';
}

(async function(){
  let bad=0;
  const dirs=[];
  function mkapp(mutated){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut32_'));
    dirs.push(dir);
    const f=path.join(dir,'app.html');
    fs.writeFileSync(f,mutated,'utf8');
    return f;
  }
  console.log('===== 基线（未变异）应全绿 =====');
  {
    const x=await runOne(APP);
    console.log('  v72.js exit='+x.code+'  '+summarize(x.out));
    if(x.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
  }
  for(const m of mutations){
    let mutated;
    try{mutated=m.apply(real)}catch(e){console.log('\n❌ 锚点缺失：mut32_dyn.js:'+m.n+' '+e.message);bad++;continue}
    if(mutated===real){console.log('\n[!!] '+m.n+' 变异未生效');bad++;continue}
    const r=await runOne(mkapp(mutated));
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log('\n'+(r.code!==0&&caught?'[OK] ':'[!!] ')+m.n);
    console.log('  exit='+r.code+'  '+summarize(r.out)+'  捕获 '+failLines.length+' 条');
    m.expect.forEach(function(x){
      const hit=failLines.filter(function(l){return l.indexOf(x)>=0})[0];
      console.log('  ↳ '+(hit?hit.trim().slice(0,150):'（未命中：'+x+'）'));
    });
    if(!(r.code!==0&&caught))bad++;
  }
  dirs.forEach(function(d){try{fs.rmSync(d,{recursive:true,force:true})}catch(e){}});
  console.log(bad
    ? ('\n===== 动态变异自证: '+bad+' 处未咬合 =====')
    : ('\n===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 条均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
