// _qa/qax_static.js —— 【v72 终验·补静态变异】独立于 mut32 的 6 条新变异，跑 data.js 看是否变红
// 目的：证明 v72 新增断言「真的在守东西」，并如实报出「静态层守不住、只能靠动态」的洞。
// 用法：node _qa/qax_static.js
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,80));
  return src.split(from).join(to);
}

const mutations=[
  { n:'QS1 vmodeOf 恒返回 auto（形态永远不生效：切了等于没切）',
    apply:function(s){return rep(s,"  return (VMODES.indexOf(m)>=0)?m:'auto';","  return 'auto';")},
    expect:['vmodeOf 读侧回落 auto（非法值不生效）'] },

  { n:'QS2 modeHTML 末条改成 return tblHTML(view)（脏值静默变表格）',
    apply:function(s){return rep(s,
      "  if(mode==='gallery')return galleryHTML(modeView(view,'gallery'));\n  return '';",
      "  if(mode==='gallery')return galleryHTML(modeView(view,'gallery'));\n  return tblHTML(view);")},
    expect:["modeHTML 末条 return ''（不是 return tblHTML(view)）"] },

  { n:'QS3 vfilterAllowed 加回页/视图白名单（筛选条从 41 缩回少数视图）',
    apply:function(s){
      s=rep(s,"function vfilterAllowed(view){\n  if(!view||!view.ds||!view.key)return false;",
        "var VFILTER_ON=['home/acttoday'];\nfunction vfilterAllowed(view){\n  if(!view||!view.ds||!view.key)return false;\n  if(VFILTER_ON.indexOf(String(ui.page)+'/'+String(view.key))<0)return false;");
      return s},
    expect:['VFILTER_ON 白名单已删（不再按页/视图名单放行）'] },

  { n:'QS4 pageActionBtn 换回 data-act="new"（页头直达新建，需求 B 回退）',
    apply:function(s){return rep(s,
      "  return '<button class=\"nt-new\" data-act=\"quick\">'+ic('plus')+' 快速新增</button>';",
      "  return '<button class=\"nt-new\" data-act=\"new\" data-ds=\"'+(pageDsOf(p,v)||'')+'\">'+ic('plus')+' 新建记录</button>';")},
    expect:['页头按钮 = 快速新增'] },

  { n:'QS5 setAccountHTML 把 export / clear 两个入口加回来（账户区又变成复制品）',
    apply:function(s){return rep(s,"  h+=setRowHTML('数据与备份',",
      "  h+=setRowHTML('备份与还原','<button class=\"nt-tb\" data-act=\"export\">导出 JSON</button><button class=\"nt-tb\" data-act=\"import\">导入</button>','');\n"+
      "  h+=setRowHTML('本机数据','<button class=\"nt-tb\" data-act=\"clear\">清空数据</button>','');\n"+
      "  h+=setRowHTML('数据与备份',")},
    expect:['D5 [v72] 账户区不再复制导出/导入/清空入口（三个 data-act 都不出现）'] },

  { n:'QS7 VFILTER_EXTRA 删掉 topic 的 color（选题库回到「放行但没条」）',
    apply:function(s){return rep(s,"achieve:['rarity','unlocked'],topic:['color']","achieve:['rarity','unlocked']")},
    // 【v73·记账】该断言在 data.js 里已随 VFILTER_EXTRA 追加 entry/billcat 而改名 → expect 同步（只改名字，不改判据）
    expect:['VFILTER_EXTRA 登记 idea/routineplan/routineitem/achieve/topic 五个 ds + v73 的 entry/billcat'] },

  { n:'QS6 canMode 对 calendar 恒 true（无日期数据集也能切到空月历）',
    apply:function(s){return rep(s,"  if(mode==='calendar')return calFieldOfOk(view);","  if(mode==='calendar')return true;")},
    // 【终验·补】data.js 已补上 canMode 的日历分支双锚（正向 calFieldOfOk + 反向不得 return true），
    //   所以这条不再是「盲区探测」，而是有预设断言的正式变异。
    expect:['canMode 的日历分支走 calFieldOfOk(view)，不得退化成恒 true（否则任意 ds 可选空月历）'] }
];

function runData(mutated){
  const logs=[],origLog=console.log,origExit=process.exit,origRead=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){if(String(p)===APP)return mutated;return origRead.apply(fs,arguments)};
  try{delete require.cache[require.resolve('./data.js')];require('./data.js')}
  catch(e){if(!e||!e.__exit)code='THROW:'+(e&&e.message)}
  finally{fs.readFileSync=origRead;console.log=origLog;process.exit=origExit}
  return {code:code,fails:logs.filter(function(l){return l.indexOf('[FAIL]')>=0})};
}

let bad=0;
const real0=runData(real);
console.log('===== 基线（未变异）应全绿 =====');
console.log('  code='+real0.code+'  FAIL='+real0.fails.length);
if(real0.code!==0){bad++;console.log('  [!!] 基线不为 0，结果不可信')}

mutations.forEach(function(m){
  console.log('\n===== '+m.n+' =====');
  let mutated;
  try{mutated=m.apply(real)}catch(e){console.log('  [!!] 变异构造失败: '+e.message);bad++;return}
  if(mutated===real){console.log('  [!!] 变异未生效');bad++;return}
  const r=runData(mutated);
  const caught=m.expect.length?m.expect.every(function(x){return r.fails.some(function(l){return l.indexOf(x)>=0})}):null;
  if(!m.expect.length){
    console.log('  '+(r.code!==0?'[存活-但变红]':'[存活]')+' code='+r.code+'  捕获 '+r.fails.length+' 条 —— 本条**没有预设断言**，用于探测静态层盲区');
    r.fails.slice(0,4).forEach(function(l){console.log('  ↳ '+l.trim().slice(0,160))});
    return;
  }
  console.log('  '+(r.code!==0&&caught?'[OK] ':'[!!] ')+'code='+r.code+'  捕获 '+r.fails.length+' 条');
  m.expect.forEach(function(x){
    const hit=r.fails.filter(function(l){return l.indexOf(x)>=0})[0];
    console.log('  ↳ '+(hit?hit.trim().slice(0,160):'（未命中：'+x+'）'));
  });
  if(!(r.code!==0&&caught))bad++;
});

console.log(bad?('\n===== 静态补变异: '+bad+' 处未咬合 ====='):('\n===== 静态补变异: '+mutations.length+'/'+mutations.length+' 条均被捕获 ✅ ====='));
process.exit(bad?1:0);
