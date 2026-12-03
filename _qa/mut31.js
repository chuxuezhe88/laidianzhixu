// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut31.js —— 【v71 六项需求】静态变异自证（跑 v71s.js，毫秒级）
// 目的：证明 v71s.js 的每条结构断言**真的在守东西**——把登记改坏一处，看对应断言是否变红。
//   改不红 = 断言是假的 / 等价变异体，必须报出来。
// 用法：node _qa/mut31.js
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

function rep(src,from,to){if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,70));return src.split(from).join(to)}
// 只替换**第一处**（用来模拟「四处下拉里漏改了一处」）
function repFirst(src,from,to){
  const i=src.indexOf(from);
  if(i<0)throw new Error('源串找不到：'+from.slice(0,70));
  return src.slice(0,i)+to+src.slice(i+from.length);
}

const mutations=[
  { n:'S1 四处 priority 下拉里漏改一处（改回旧的 P0/P1/P2 词表）',
    apply:function(src){
      return repFirst(src,
        "{key:'priority',label:'优先级',type:'select',options:function(){return PRIO_OPTS}},",
        "{key:'priority',label:'优先级',type:'select',options:['P0','P1','P2']},");
    },
    expect:['priority 下拉读 PRIO_OPTS 的地方恰 4 处'] },

  { n:'S2 PRIO_OLD 删掉 P2 → Ⅳ 的映射（历史 P2 记录将不再迁移）',
    apply:function(src){return rep(src,",'P2':'Ⅳ 不重要不紧急'",'')},
    expect:['PRIO_OLD 三条历史映射'] },

  { n:'S3 PRIO_PATH 删掉 ending/items（结局的历史优先级将静默不迁移）',
    apply:function(src){return rep(src,",'ending/items':'ending'",'')},
    expect:['PRIO_PATH 登记四条'] },

  { n:'S4 normalize 把 STRUCT 二级键当 ds 名传（复现工程师踩过的静默失效）',
    apply:function(src){return rep(src,"normPrioFields(g+'/'+kk,d[g][kk]);","normPrioFields(kk,d[g][kk]);")},
    expect:['normalize 里调用 normPrioFields','normalize 里没有把二级键当 ds 名传'] },

  { n:'S6 删掉 .pill.green（Ⅲ 不重要紧急失去绿色象限色）',
    apply:function(src){return rep(src,'.pill.green{background:var(--greenbg);color:var(--green)}\n','')},
    expect:['四象限配色类齐全'] },

  { n:'S7 SET_TABS 删掉「外观」一格（左导航从 7 项掉到 6 项）',
    apply:function(src){return rep(src,"  {key:'appear',label:'外观',icon:'moon'},\n",'')},
    expect:['[v96.1] SET_TABS 声明与分派一一对应'] },

  { n:'S8 recordModalHTML 恢复 desc（头部又重复一遍记录名）',
    apply:function(src){
      return rep(src,
        'return modalFrame({title:title,wide:true,body:recordModalBody(m.ds,r),footer:footer});',
        "return modalFrame({title:title,desc:recTitle(m.ds,r),wide:true,body:recordModalBody(m.ds,r),footer:footer});");
    },
    expect:['recordModalHTML 不再给头部传 desc'] },

  { n:'S9 settings 白名单塞进旧的 dietTarget（旧残留键重新回到配置里）',
    // 【v96】defDate 行尾单引号仍在；期望断言名随键数 11→15 改名
    apply:function(src){return rep(src,'    defDate:\'today\'','    defDate:\'today\',dietTarget:1800')},
    expect:['[v96.1] settings 没有野键'] },

  { n:'S10 QUICK_OPTS 删掉图书馆入口',
    apply:function(src){return rep(src,"  {ds:'collection',icon:'db',label:'图书馆',desc:'一本收藏的书 / 影音',g:'内容'},\n",'')},
    expect:['QUICK_OPTS 含 collection 且 label=图书馆'] }
];

function runS(mutated){
  const logs=[];
  const origLog=console.log,origExit=process.exit,origRead=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){
    if(String(p)===APP)return mutated;
    return origRead.apply(fs,arguments);
  };
  try{
    delete require.cache[require.resolve('./v71s.js')];
    require('./v71s.js');
  }catch(e){
    if(!e||!e.__exit)code='THROW:'+(e&&e.message);
  }finally{
    fs.readFileSync=origRead;console.log=origLog;process.exit=origExit;
  }
  return {
    code:code,
    failLine:(logs.filter(function(l){return l.indexOf('静态汇总')>=0||l.indexOf('PASS ')>=0}).pop())||'(无汇总行)',
    fails:logs.filter(function(l){return l.indexOf('[FAIL]')>=0})
  };
}

let bad=0;
console.log('===== 基线（未变异）应全绿 =====');
(function(){
  const r=runS(real);
  console.log('  PASS 行: '+r.failLine+'   code='+r.code);
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 自证结果不可信')}
})();

for(const m of mutations){
  console.log('\n===== '+m.n+' =====');
  let mutated;
  try{mutated=m.apply(real)}catch(e){console.log('  [!!] 变异构造失败: '+e.message);bad++;continue}
  if(mutated===real){console.log('  [!!] 变异未生效（源码未变化）');bad++;continue}
  const r=runS(mutated);
  const caught=m.expect.every(function(x){return r.fails.some(function(l){return l.indexOf(x)>=0})});
  console.log('  '+(r.code!==0&&caught?'[OK] ':'[!!] ')+'code='+r.code+'  捕获 '+r.fails.length+' 条');
  m.expect.forEach(function(x){
    const hit=r.fails.filter(function(l){return l.indexOf(x)>=0})[0];
    console.log('  ↳ '+(hit?hit.trim().slice(0,140):'（未命中：'+x+'）'));
  });
  if(!(r.code!==0&&caught))bad++;
}

console.log(bad
  ? ('\n===== 静态变异自证: '+bad+' 处未咬合 =====')
  : ('\n===== 静态变异自证: '+mutations.length+'/'+mutations.length+' 条均被捕获 ✅ ====='));
process.exit(bad?1:0);
