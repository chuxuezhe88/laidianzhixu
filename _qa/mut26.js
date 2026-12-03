// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut26.js —— 【2026-10-28·列表子字段 + 工具栏筛选条】静态变异自证
// 口径：在内存里改坏筛选引擎（摘掉调用 / 去掉页 id / 去掉去重 / 去掉候选校验 / 不清键 /
//       空态恒回落 / later 并入 week / 注释吞掉函数声明 / 删掉「无日期」档）→ 交给 data.js 跑，
//       对应断言必须变红。基线（未变异）必须全绿，否则自证不可信。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

function mustHave(src,needle,name){
  if(src.indexOf(needle)<0)throw new Error('变异锚点缺失（'+name+'）: '+needle);
  return src;
}
function sub(src,a,b,name){
  mustHave(src,a,name);
  return src.replace(a,function(){return b});
}

const mutations=[
  {
    n:'M1 rowsOf 摘掉 applyViewFilter 调用（筛选完全失效）',
    expect:['顺序 = 页级sel → view.filter → applyViewFilter → 搜索 → 排序',
            '[反向] applyViewFilter 全站只有'],
    apply:function(src){
      return sub(src,'rows=applyViewFilter(rows,view);','/* M1: 调用被摘掉 */;','M1');
    }
  },
  {
    n:'M2 vfilterKey 去掉页 id（跨页同名视图串味）',
    expect:['键 = 「页id/视图key」','同一视图 key 在不同页 → 不同键'],
    apply:function(src){
      return sub(src,"return String(ui.page==null?'':ui.page)+'/'+String(view.key);",
        'return String(view.key);','M2');
    }
  },
  {
    n:'M3 vfilterDimsOf 去掉页级去重（任务页冒出「类型」第二个控件）',
    expect:['页级已覆盖 kind → 只剩 3 维'],
    apply:function(src){
      return sub(src,'if(covered.indexOf(String(k))>=0)return;','if(false)return;','M3');
    }
  },
  {
    n:'M4 vfilterOf 去掉候选校验（非法值照样生效）',
    expect:['非法值被丢掉（选项被删后自动失效）'],
    apply:function(src){
      return sub(src,'if(hit)out[d.key]=v;','out[d.key]=v;','M4');
    }
  },
  {
    n:'M5 clearVfilter 不清键（按钮点了没用）',
    expect:['clearVfilter 删掉本视图的键'],
    apply:function(src){
      const a='function clearVfilter(view){\n  var k=vfilterKey(view);\n  if(!k)return;\n  delete ui.vfilter[k];';
      return sub(src,a,'function clearVfilter(view){\n  var k=vfilterKey(view);\n  if(!k)return;','M5');
    }
  },
  {
    n:'M6 emptyText 恒回落原文案（有筛选也说「还没有内容」）',
    expect:['有筛选 → 换成「没有符合筛选条件的记录…」'],
    apply:function(src){
      return sub(src,'var f=!!(view&&vfilterAllowed(view)&&vfilterCount(view)>0);','var f=false;','M6');
    }
  },
  {
    n:'M7 dueStateOf 把 later 并入 week（更远日期被误筛出来）',
    expect:['下周一（更远）→ later'],
    apply:function(src){
      return sub(src,"  if(d<=addDays(weekStart(),6))return 'week';\n  return 'later';",
        "  if(d<=addDays(weekStart(),6))return 'week';\n  return 'week';",'M7');
    }
  },
  {
    n:'M8 事故复现：函数声明被粘进上一行注释（吞掉行尾换行）',
    expect:['S0.4 [反向] 无「函数声明被注释吞掉」形态'],
    apply:function(src){
      const i=src.indexOf('function vfilterBarHTML(view){');
      if(i<0)throw new Error('变异锚点缺失（M8）');
      const ls=src.lastIndexOf('\n',i)+1;      // 该行的行首
      return src.slice(0,ls)+'// '+src.slice(ls);   // 行首补 // → 整行声明变注释
    }
  },
  {
    n:'M9 DUE_STATE_OPTS 删掉「无日期」档（漏填截止日的记录无从清理）',
    expect:['DUE_STATE_OPTS 四档 = 逾期/今天/本周内/无日期'],
    apply:function(src){
      return sub(src,"{value:'week',label:'本周内'},{value:'none',label:'无日期'}]",
        "{value:'week',label:'本周内'}]",'M9');
    }
  },
  {
    n:'M10 vfilterKindOpts 只返回共用池（池外历史值永远筛不到）',
    expect:['池在前（保持池原顺序）+ 历史值追加在后（首次出现顺序去重）'],
    apply:function(src){
      return sub(src,"  // ② 历史自由值追加在后，按**首次出现顺序**（记录数组顺序），与池重复的自动跳过\n  liveList(ds).forEach(function(r){\n    if(r)push(r.kind,r.kind);\n  });",
        '  // M10: 历史自由值并集被删','M10');
    }
  },
  {
    n:'M11 vfilterKindOpts 改走 rowsOf（当前筛选把候选筛没了，用户再也选不回来）',
    expect:['取数走 liveList(ds)（不受当前筛选影响）'],
    apply:function(src){
      return sub(src,'  liveList(ds).forEach(function(r){\n    if(r)push(r.kind,r.kind);',
        '  rowsOf({ds:ds,key:""}).forEach(function(r){\n    if(r)push(r.kind,r.kind);','M11');
    }
  },
  {
    n:'M12 vfilterKindOpts 回写共用池（一次渲染把历史值永久塞进 settings → 污染数据/进云同步）',
    expect:['绝不回写共用池'],
    apply:function(src){
      return sub(src,'    if(r)push(r.kind,r.kind);',
        '    if(r&&r.kind)addKindTo(ds,"kind",r.kind);\n    if(r)push(r.kind,r.kind);','M12');
    }
  },
  {
    n:'M13 分组竖线条件丢掉 vcfgAllowed（无 ds 视图留一条孤立竖线 / 非白名单视图乱出线）',
    expect:['竖线条件 = fb && vcfgAllowed(v)'],
    apply:function(src){
      return sub(src,"((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')",
        "((fb)?'<span class=\"vcfg-sep\"></span>':'')",'M13');
    }
  },
  {
    n:'M14 页级「全部类型」退回纯池（kindFilterOpts → kindOptsOf，任务页池外值又筛不到）',
    expect:['任务页声明多维度过滤条（关卡+类型，类型走池∪历史值）',
            '[反向] 任务页「全部类型」不得退回只读共用池'],
    apply:function(src){
      return sub(src,"{key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}",
        "{key:'kind',label:'全部类型',opts:function(){return kindOptsOf('task','kind').map(function(k){return{value:k,label:k}})}}",'M14');
    }
  }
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
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信');r.fails.slice(0,5).forEach(function(l){console.log('  ↳ '+l.trim())})}
})();
console.log('');
mutations.forEach(function(m){
  console.log('===== '+m.n+' =====');
  let mutated;
  try{mutated=m.apply(real)}catch(e){bad++;console.log('  ❌ 锚点缺失：mut26.js:'+e.message);return}
  if(mutated===real){bad++;console.log('  [!!] 变异未生效（源码未改变）');return}
  const r=runData(mutated);
  const missing=m.expect.filter(function(x){return !r.fails.some(function(l){return l.indexOf(x)>=0})});
  const caught=missing.length===0;
  console.log('  '+r.failLine+'  code='+r.code+(caught?'  ✅ 目标断言已捕获':'  ❌ 目标断言未捕获'));
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！');return}
  if(!caught){bad++;console.log('  [!!] 未命中：'+JSON.stringify(missing))}
  r.fails.slice(0,4).forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())});
  console.log('');
});
console.log(bad?('===== 静态变异自证: '+bad+' 处未咬合（需加固断言）=====')
             :('===== 静态变异自证: '+mutations.length+'/'+mutations.length+' 变异均被目标断言捕获 ✅ ====='));
process.exit(bad?1:0);
