// _qa/qax_dyn.js —— 【v72 终验·补动态变异】5 条新变异，跑独立探针 qa_v72_ind.js（真无头 Edge）
// 目的：证明行为层断言有牙齿，并**精确报出打红了哪几条**（定位干净 = 不是一堆断言陪跑）。
// 用法：node _qa/qax_dyn.js
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,80));
  return src.split(from).join(to);
}

const mutations=[
  { n:'QD1 canMode 对 calendar 恒 true（无日期数据集可选空月历）', sec:'modes',
    apply:function(s){return rep(s,"  if(mode==='calendar')return calFieldOfOk(view);","  if(mode==='calendar')return true;")},
    expect:['日历可选性 = 「ds 登记了主日期」（不多不少）'] },

  { n:'QD2 vfilterAllowed 加回白名单（筛选条覆盖缩水）', sec:'coverage',
    apply:function(s){
      return rep(s,"function vfilterAllowed(view){\n  if(!view||!view.ds||!view.key)return false;",
        "var VFILTER_ON=['home/acttoday','action/actions'];\nfunction vfilterAllowed(view){\n  if(!view||!view.ds||!view.key)return false;\n  if(VFILTER_ON.indexOf(String(ui.page)+'/'+String(view.key))<0)return false;")},
    // 【v73·记账】42 → 44（billing/flow + billing/accounts 各出条）→ expect 同步（只改数字，不改判据）
    expect:['真有筛选条（toolbarHTML 里含 data-vfilter）的视图数 = 44'] },

  { n:'QD3 boardFieldOf 放开 tags（多值字段 → 看板零卡片）', sec:'modes',
    apply:function(s){return rep(s,"  if(!f||f.type!=='select')return false;","  if(!f)return false;")},
    expect:['看板可选性 = 「有单值可分列字段」（不多不少）'] },

  { n:'QD4 setVmode 写侧失效（下拉能选，但形态永远不生效）', sec:'modes',
    apply:function(s){return rep(s,"  else ui.vmode[k]=m;","  else ui.vmode[k]='auto';")},
    expect:['形态下拉走真实 change 事件（data-vmode）→ ui.vmode 写入 + 渲染换渲染器'] },

  { n:'QD6 删掉 pageActionBtn 的 pageHasDs 闸门（settings 页头又长出「快速新增」）', sec:'buttons',
    apply:function(s){return rep(s,"  if(!pageHasDs(p))return '';       // 【v72·补】本页没有任何 ds 视图（如「设置」）→ 不出钮\n","")},
    expect:['无 ds 的页面（settings）任何视图的页头都不出「快速新增」','settings 页头实测为空'] },

  { n:'QD5 applyViewFilter 去掉 String() 强转（unlocked 布尔底层值 → 筛选恒 0 条）', sec:'dims',
    apply:function(s){return rep(s,"      }else if(String(r[k]==null?'':r[k])!==v)return false;",
      "      }else if(r[k]!==v)return false;")},
    expect:['筛「未解锁」→ 只出 locked=false 的记录'] }
];

function runOne(mutated,sec){
  return new Promise(function(resolve){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqaqax_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,mutated,'utf8');
    const p=spawn(process.execPath,[path.join(__dirname,'qa_v72_ind.js'),sec],{
      env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='',err='';
    p.stdout.on('data',function(d){out+=d.toString()});
    p.stderr.on('data',function(d){err+=d.toString()});
    p.on('close',function(code){resolve({code:code,out:out,err:err,tmp:dir})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    console.log('\n===== '+m.n+' =====');
    let mutated;
    try{mutated=m.apply(real)}catch(e){console.log('  [!!] 变异构造失败: '+e.message);bad++;continue}
    const r=await runOne(mutated,m.sec);
    const fails=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return fails.some(function(l){return l.indexOf(x)>=0})});
    console.log('  '+(r.code!==0&&caught?'[OK] ':'[!!] ')+'exit='+r.code+'  section='+m.sec+'  打红 '+fails.length+' 条');
    fails.forEach(function(l){console.log('  ↳ '+l.trim().slice(0,190))});
    if(!(r.code!==0&&caught)){bad++;console.log('  !! 未命中期望: '+m.expect.join(' | '))}
    try{fs.rmSync(r.tmp,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('\n===== 动态补变异: '+bad+' 处未咬合 ====='):('\n===== 动态补变异: '+mutations.length+'/'+mutations.length+' 条均被精确打红 ✅ ====='));
  process.exit(bad?1:0);
})();
