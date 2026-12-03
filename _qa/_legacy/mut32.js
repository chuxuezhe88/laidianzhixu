// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut32.js —— 【v72 五形态 + 按钮对调 + 设置去重】静态变异自证（跑 data.js，秒级）
// 目的：证明 data.js 里 v72 新增的那些断言**真的在守东西** —— 把实现改坏一处，看对应断言是否变红。
//   改不红 = 断言是假的 / 等价变异体，必须报出来。
// 用法：node _qa/mut32.js
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,70));
  return src.split(from).join(to);
}

const mutations=[
  { n:'M1 形态改存 localStorage（跨会话残留，用户下次打开发现视图变形）',
    apply:function(src){return rep(src,'  else ui.vmode[k]=m;\n  refreshAll();',
      '  else{ui.vmode[k]=m;try{localStorage.setItem("wb_xiren_vmode",JSON.stringify(ui.vmode))}catch(e){}}\n  refreshAll();')},
    expect:['[反向] 形态不得写 localStorage（刷新即复位）'] },

  { n:'M2 形态改成单键 view.key（关卡页切日历会连带改掉任务页/结局页/选题库）',
    apply:function(src){return rep(src,'function vmodeKey(view){return vfilterKey(view)}',
      'function vmodeKey(view){return view?String(view.key):""}')},
    expect:['形态键复用 vfilterKey 的唯一实现'] },

  { n:'M3 modeHTML 兜底写成 return tblHTML(view)（脏值静默变表格）',
    apply:function(src){return rep(src,
      "  if(mode==='gallery')return galleryHTML(modeView(view,'gallery'));\n  return '';",
      "  if(mode==='gallery')return galleryHTML(modeView(view,'gallery'));\n  return tblHTML(view);")},
    expect:["modeHTML 末条 return ''（不是 return tblHTML(view)）"] },

  { n:'M4 vmodeOf 不再校验值域（脏值直接透传 → 未来第六种形态静默进它不认识的分支）',
    apply:function(src){return rep(src,"  return (VMODES.indexOf(m)>=0)?m:'auto';","  return m||'auto';")},
    expect:['vmodeOf 读侧回落 auto（非法值不生效）'] },

  { n:'M5 viewBodyHTML 的形态分支插到 focus 之后（focus 页会被形态抢走 → 计时器消失）',
    apply:function(src){return rep(src,
      "  var mode=vmodeOf(v); if(mode!=='auto')return modeHTML(v,mode);\n  if(v.type==='focus')return focusHTML();",
      "  if(v.type==='focus')return focusHTML();\n  var mode=vmodeOf(v); if(mode!=='auto')return modeHTML(v,mode);")},
    expect:['viewBodyHTML 形态分支在 focus 分支**之前**（否则 focus 页会被形态抢走）'] },

  { n:'M6 boardHTML 的字段守卫挪到 fieldOpts 之后（f 为 undefined 时整页白屏）',
    apply:function(src){return rep(src,
      "  if(!f)return '<div class=\"empty\">这个视图没有可分组的字段，看板分不出列。</div>';\n",
      '')},
    expect:['boardHTML：字段守卫在 fieldOpts 调用之前（f 为 undefined 会 TypeError 白屏）'] },

  { n:'M7 boardFieldOf 放开到 tags 字段（看板渲染零张卡片，记录看起来全丢了）',
    apply:function(src){return rep(src,"  if(!f||f.type!=='select')return false;","  if(!f)return false;")},
    expect:['boardFieldOf 只认「单值 select 且有选项」的字段（tags 会让看板零卡片）'] },

  { n:'M8 删掉 .gl-card.done（已完成的画廊卡片不再变淡）',
    apply:function(src){return rep(src,'.gl-card.done{opacity:.55}\n','')},
    expect:['画廊 CSS 第 3 条'] },

  { n:'M9 画廊空态绕过 emptyText（筛空时说「还没有内容」，像数据丢了）',
    apply:function(src){return rep(src,
      "  if(!rows.length)return '<div class=\"empty\">'+emptyText(view,'还没有内容，点右上角「新建」添加第一条。')+'</div>';\n  h+='<div class=\"nt-gl\">';",
      "  if(!rows.length)return '<div class=\"empty\">还没有内容，点右上角「新建」添加第一条。</div>';\n  h+='<div class=\"nt-gl\">';")},
    expect:['galleryHTML 空态走 emptyText'] },

  { n:'M10 页头按钮改回「新建<ds>」（需求 B 对调被回退）',
    apply:function(src){return rep(src,
      "  return '<button class=\"nt-new\" data-act=\"quick\">'+ic('plus')+' 快速新增</button>';",
      "  return '<button class=\"nt-new\" data-act=\"new\" data-ds=\"level\">'+ic('plus')+' 新建关卡</button>';")},
    expect:['页头按钮 = 快速新增'] },

  { n:'M11 卡片头按钮改回「快速新增」（两侧又重复成同一颗按钮）',
    apply:function(src){return rep(src,
      "  return '<button class=\"nt-tb\" data-act=\"new\" data-ds=\"'+ds+'\">'+ic('plus')+' 新建'+esc(label)+'</button>';",
      "  return '<button class=\"nt-tb\" data-act=\"quick\">'+ic('plus')+' 快速新增</button>';")},
    expect:['卡片头按钮 = 新建<ds>'] },

  { n:'M12 账户区把「清空数据」整行加回来（与「数据与备份」重复）',
    apply:function(src){return rep(src,
      "  h+=setRowHTML('数据与备份',",
      "  h+=setRowHTML('本机数据','<button class=\"nt-tb\" data-act=\"clear\">清空数据</button>','');\n  h+=setRowHTML('数据与备份',")},
    expect:['D5 [v72] 账户区不再复制导出/导入/清空入口（三个 data-act 都不出现）'] },

  { n:'M13 groupHTML 空态判据退回 buckets.length（扁平分支渲染出 0 条小标题）',
    apply:function(src){return rep(src,
      '  if(!rows.length)return h+\'<div class="empty">\'+emptyText(view,\'还没有内容，点右上角「新建」添加第一条。\')+\'</div>\';',
      '  if(!buckets.length)return h+\'<div class="empty">\'+emptyText(view,\'还没有内容，点右上角「新建」添加第一条。\')+\'</div>\';')},
    expect:['空态判据改 rows.length（扁平分支恒有一个桶）'] },

  { n:'M14 竖线条件从 (fb&&vcfgAllowed(v)) 放宽成只判 fb（无 ds 视图会留孤立竖线）',
    apply:function(src){return rep(src,"+((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')+modeBarHTML(v)",
      "+(fb?'<span class=\"vcfg-sep\"></span>':'')+modeBarHTML(v)")},
    expect:['右侧分组竖线挂在 .right 首位，且同时要 fb 与 vcfgAllowed(v)（无 ds 视图不留孤立竖线）'] },

  { n:'M15 setVmode 不再做闸门校验（可把看板设到没有分组字段的数据集上）',
    apply:function(src){return rep(src,"  if(m!=='auto'&&!canMode(view,m))return;        // ② 拒当前不可用的形态\n",'')},
    expect:['setVmode 过形态闸门'] },

  // ---- 【team-lead 点名】quality「档位」这条派生维度必须至少有 1 条能咬的变异 ----
  { n:'M16 删掉 applyViewFilter 的 tier 分支（档位筛选静默失效：筛任何档都是 0 条）',
    apply:function(src){return rep(src,
      "      }else if(k==='tier'){\n        // 档位：派生判定，唯一口径 qualRank(qualValue(rec))，与属性面板显示的档位同源\n        if(qualRank(qualValue(r))!==v)return false;\n",
      '')},
    expect:['applyViewFilter 有 tier 判定，且走 qualRank(qualValue(r)) 唯一口径'] },

  { n:'M17 vfilterDimsOf 不再给 quality 追加 tier（属性面板 / 属性列表又变回「放行但没条」）',
    apply:function(src){return rep(src,
      "  if(ds==='quality')out.push({key:'tier',label:vfilterLabel('tier'),opts:qualTierOpts()});\n",'')},
    expect:["vfilterDimsOf 给 quality 追加 tier 维度"] },

  { n:'M18 VFILTER_EXTRA 删掉 idea 的 stage（选题库退回「放行但没条」）',
    apply:function(src){return rep(src,"var VFILTER_EXTRA={idea:['stage'],",'var VFILTER_EXTRA={')},
    expect:['VFILTER_EXTRA 登记 idea/routineplan/routineitem/achieve/topic 五个 ds'] }
];

function runM(mutated){
  const logs=[];
  const origLog=console.log,origExit=process.exit,origRead=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){if(String(p)===APP)return mutated;return origRead.apply(fs,arguments)};
  try{
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  }catch(e){
    if(!e||!e.__exit)code='THROW:'+(e&&e.message);
  }finally{
    fs.readFileSync=origRead;console.log=origLog;process.exit=origExit;
  }
  return {
    code:code,
    fails:logs.filter(function(l){return l.indexOf('[FAIL]')>=0})
  };
}

let bad=0;
console.log('===== 基线（未变异）应全绿 =====');
(function(){
  const r=runM(real);
  console.log('  code='+r.code+'  FAIL 行='+r.fails.length);
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 自证结果不可信')}
})();

for(const m of mutations){
  console.log('\n===== '+m.n+' =====');
  let mutated;
  try{mutated=m.apply(real)}catch(e){console.log('  [!!] 变异构造失败: '+e.message);bad++;continue}
  if(mutated===real){console.log('  [!!] 变异未生效（源码未变化）');bad++;continue}
  const r=runM(mutated);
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
