// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut26_dyn.js —— 【2026-10-28·列表子字段 + 工具栏筛选条】动态变异自证
// 口径：变异副本交给 port26 实跑（QA_APP 指向副本，不动主文件），对应断言必须变红。
//   覆盖：筛选被摘掉 / 键丢页 id（串味）/ 不清键 / 空态恒回落 / 下拉不出 on 态 /
//         页级去重被删 / 候选校验被删。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function sub(src,a,b,name){
  if(src.indexOf(a)<0)throw new Error('变异锚点缺失（'+name+'）: '+a);
  return src.replace(a,function(){return b});
}

const mutations=[
  {
    n:'D1 rowsOf 摘掉 applyViewFilter（筛选完全失效，行数不再收窄）',
    expect:['优先级=Ⅰ 重要且紧急 → 只剩 A1/A5','截止态=无日期 能把空日期行单独筛出来'],
    apply:function(src){return sub(src,'rows=applyViewFilter(rows,view);','/* D1 */;','D1')}
  },
  {
    n:'D2 vfilterKey 去掉页 id（home/acttoday 的筛选串到 action/acttoday）',
    expect:['设筛选后 ui.vfilter 只有一个键 home/acttoday','两个视图的键并存'],
    apply:function(src){
      return sub(src,"return String(ui.page==null?'':ui.page)+'/'+String(view.key);",
        'return String(view.key);','D2');
    }
  },
  {
    n:'D3 clearVfilter 不清键（「清除筛选」按钮点了没用）',
    expect:['清除后本视图的键被删掉','清除后行恢复 5 条'],
    apply:function(src){
      const a='function clearVfilter(view){\n  var k=vfilterKey(view);\n  if(!k)return;\n  delete ui.vfilter[k];';
      return sub(src,a,'function clearVfilter(view){\n  var k=vfilterKey(view);\n  if(!k)return;','D3');
    }
  },
  {
    n:'D4 emptyText 恒回落原文案（有筛选时仍说「今天没有待做的行动」）',
    expect:['有筛选 + 0 行 → 5 处都输出'],
    apply:function(src){return sub(src,'var f=!!(view&&vfilterAllowed(view)&&vfilterCount(view)>0);','var f=false;','D4')}
  },
  {
    n:'D5 下拉不再输出 on 态（用户看不出筛选正在生效）',
    expect:['生效的下拉带 on 态'],
    apply:function(src){return sub(src,"(cur[d.key]?' on':'')","''",'D5')}
  },
  {
    n:'D6 vfilterDimsOf 去掉页级去重（任务页冒出第二个「类型」控件）',
    expect:['task/tsk_tbl 下拉数 = 3'],
    apply:function(src){return sub(src,'if(covered.indexOf(String(k))>=0)return;','if(false)return;','D6')}
  },
  {
    n:'D7 vfilterOf 去掉候选校验（非法值 P9 当成有效筛选 → 全空）',
    expect:['非法值（P9 不在候选内）不生效 → 5 行全在'],
    apply:function(src){return sub(src,'if(hit)out[d.key]=v;','out[d.key]=v;','D7')}
  },
  {
    n:'D8 类型候选退回纯池（池外历史值在行内看得见却永远筛不到）',
    expect:['home/acttoday 类型下拉含池外历史值'],
    apply:function(src){
      // vfilterDimsOf 的 kind 分支改回 fieldOpts（纯池）
      return sub(src,'      opts=vfilterKindOpts(ds);','      opts=fieldOpts(f).map(function(o){return (o&&typeof o===\'object\')?o:{value:o,label:o}});','D8');
    }
  },
  {
    n:'D9 类型候选跟着当前筛选走（一设筛选候选就被筛没，用户再也选不回来）',
    expect:['筛选生效时再读候选：列表完整不收窄'],
    apply:function(src){
      // 真实缺陷形态：候选按当前视图的 kind 筛选值再收窄一遍
      //   ⚠️ 不能写成 rowsOf(curView())：那会 vfilterDimsOf → vfilterKindOpts → rowsOf 无限递归（崩栈），
      //   变成「崩溃型变异」而不是「断言型变异」——这里直接读 ui.vfilter，模拟同样的错。
      return sub(src,'  liveList(ds).forEach(function(r){\n    if(r)push(r.kind,r.kind);',
        '  var _k=vfilterKey(curView()||{}),_m=(_k&&ui.vfilter[_k])||{};\n'+
        '  liveList(ds).forEach(function(r){\n'+
        '    if(_m.kind&&String(r.kind||\'\')!==_m.kind)return;\n'+
        '    if(r)push(r.kind,r.kind);','D9');
    }
  },
  {
    n:'D10 竖线去掉 fb 条件（每个视图都画一条，不管有没有筛选条）',
    // 【v72 锚点同步】期望断言名同步为 port26 当前口径（v71 的「6 个白名单视图」已随 VCFG 白名单删除）
    expect:['竖线出现范围 = 有筛选条 且有 ds（不多不少）'],
    apply:function(src){
      // 说明：把条件改成「只留 vcfgAllowed(v)」是**等价变异体**（白名单已删，这一半恒真、杀不掉）。
      //   要杀得动必须让它在所有视图上都出现。
      return sub(src,"((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')",
        "('<span class=\"vcfg-sep\"></span>')",'D10');
    }
  },
  {
    n:'D11 任务页「全部类型」退回纯池（池外历史值在任务页筛不到）',
    expect:['任务页页级类型下拉也含池外历史值'],
    apply:function(src){
      return sub(src,"{key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}",
        "{key:'kind',label:'全部类型',opts:function(){return kindOptsOf('task','kind').map(function(k){return{value:k,label:k}})}}",'D11');
    }
  }
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port26.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  console.log('===== 基线（未变异）应全绿 =====');
  const base=await runOne(APP);
  const baseP=base.out.match(/PASS (\d+) \/ FAIL (\d+)/);
  console.log('  exit='+base.code+'  '+(baseP?('PASS '+baseP[1]+' / FAIL '+baseP[2]):'(无汇总)'));
  if(base.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
  for(const m of mutations){
    let mutated;
    try{mutated=m.apply(real)}catch(e){console.log('❌ 锚点缺失：mut26_dyn.js:'+e.message);bad++;continue}
    if(mutated===real){console.log('[!!] 变异未生效: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut26_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,mutated,'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const missing=m.expect.filter(function(x){return !failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&!missing.length?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,4).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(missing.length){bad++;console.log('  [!!] 未命中：'+JSON.stringify(missing))}
    if(r.code===0)bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 =====')
               :('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
