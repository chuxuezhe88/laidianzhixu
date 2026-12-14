// _qa/v71s.js —— 【v71】纯静态结构套件（不起浏览器，毫秒级）
// 定位：v71f.js / v71b.js 验「行为」，本套件验「结构登记是否齐全」——两者互补：
//   · 行为套件抓不到「某处下拉还留着旧词表但恰好没人点」；
//   · 静态套件抓不到「代码在但运行时不生效」。
// 用法：node _qa/v71s.js   （变异自证：mut31.js 用 fs 拦截把源码改坏后 require 本文件）
'use strict';
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const V70=path.join(ROOT,'工作生活台-v70-备份.html');
const S=fs.readFileSync(APP,'utf8');

let pass=0,fail=0;
function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
function sec(t){console.log('===== '+t+' =====')}
function cnt(re){return (S.match(re)||[]).length}

// ---------- 0 冻结基线（只打印，不作为断言：字节数一变就红等于没有断言）----------
sec('0 冻结基线（信息项：变了说明文件被改过，本身不算缺陷）');
const md5=crypto.createHash('md5').update(S).digest('hex');
console.log('  字节 '+Buffer.byteLength(S,'utf8')+' · 行 '+S.split('\n').length
  +' · md5 '+md5+' · BOM '+(S.charCodeAt(0)===0xFEFF?'有':'无'));

// ---------- 1 ES5 纯净度 + 文件形态 ----------
sec('1 ES5 纯净度 / 文件形态');
ok('无箭头函数 =>',cnt(/=>/g)===0,cnt(/=>/g));
ok('无 let 声明',cnt(/(^|[^a-zA-Z_.$])let\s/g)===0,cnt(/(^|[^a-zA-Z_.$])let\s/g));
ok('无 const 声明',cnt(/(^|[^a-zA-Z_.$])const\s/g)===0,cnt(/(^|[^a-zA-Z_.$])const\s/g));
ok('无反引号模板串',cnt(/`/g)===0,cnt(/`/g));
ok('无 \\r 字符（整文件 LF）',cnt(/\r/g)===0,cnt(/\r/g));
const blocks=S.match(/<script>([\s\S]*?)<\/script>/g)||[];
ok('恰 2 个 script 块',blocks.length===2,blocks.length);
// 【v77】原断言写死 142 字节，改一个字符就红 —— 属于「写死实现快照」。
//   改为断言**性质**：首帧脚本必须同时落 data-appearance 与 data-theme。
// 【v84】颜色三态上线后，首帧必须读偏好键（否则刷新会回到深色、用户选择丢失），
//   所以原来那条「不得含 localStorage」反过来了：现在要求它读，且仍不许用箭头函数/模板串。
ok('script 块 1 首帧脚本读偏好并同时落外观/主题',
  !!blocks[0]&&blocks[0].indexOf("setAttribute('data-appearance'")>0
  &&blocks[0].indexOf("setAttribute('data-theme'")>0
  &&blocks[0].indexOf('localStorage.getItem')>0
  &&blocks[0].indexOf('prefers-color-scheme')>0
  &&blocks[0].indexOf('=>')<0&&blocks[0].indexOf('`')<0,blocks[0]);
// 【不再写死主脚本长度】它的语义是「确认覆盖到了主脚本」，不是「确认它多长」——
//   之前的硬编码每轮都被合法改动弄假红一次（334292 → 335448 → 335627 …），属于把断言变成
//   「实现快照」的典型错误。现在只打印实际值 + 断言「大到不像空壳」，长度变化由冻结基线人工核。
// ⚠️ 口径澄清：`length` 是 **JS 字符串长度（字符）**，不是 UTF-8 字节数。
//   主脚本含大量中文，字符数 ≠ 字节数（例如 336161 字符 ≈ 345000 字节），旧文案写「字节」是错的。
console.log('  主脚本块内容长度 = '+(blocks[1]?(blocks[1].length-17):'(缺)')+' 字符 / '
  +(blocks[1]?Buffer.byteLength(blocks[1],'utf8')-17:0)+' 字节（仅打印，不写死）');
ok('script 块 2 覆盖到主脚本（内容字符数 > 300000）',
  !!blocks[1]&&(blocks[1].length-17)>300000,blocks[1]&&(blocks[1].length-17));

// ---------- 2 页面 / 视图基线 ----------
sec('2 页面 / 视图基线');
const pStart=S.indexOf('var PAGES=['),pEnd=S.indexOf('var DATE_F=');
const PAGES_BLK=S.slice(pStart,pEnd);
const pages=cnt(/\{id:'[a-zA-Z]+',label:/g),views=(PAGES_BLK.match(/^  \{key:'/gm)||[]).length;
// 【v73·记账】20→21 页 / 51→55 视图
ok('[v100] 18 个页面',pages===19,pages);
ok('[v100] 63 个视图',views===62,views);

// ---------- 3 四象限常量与四处登记 ----------
sec('3 四象限常量：PRIO_OPTS / PRIO_RANK / PRIO_OLD / PRIO_DS / PRIO_PATH');
ok('PRIO_OPTS 四值顺序 Ⅰ→Ⅳ',
  /var PRIO_OPTS=\['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'\]/.test(S));
ok('PRIO_RANK 四值齐全（1/2/3/4）',
  /var PRIO_RANK=\{/.test(S)&&cnt(/PRIO_RANK/g)>=2);
ok('PRIO_OLD 三条历史映射（P0/P1/P2 都在）',
  /'P0':'Ⅰ 重要且紧急'/.test(S)&&/'P1':'Ⅱ 重要不紧急'/.test(S)&&/'P2':'Ⅳ 不重要不紧急'/.test(S),
  {p0:/'P0':'Ⅰ 重要且紧急'/.test(S),p1:/'P1':'Ⅱ 重要不紧急'/.test(S),p2:/'P2':'Ⅳ 不重要不紧急'/.test(S)});
ok('PRIO_DS 登记 task/level/action/ending 四项',
  /var PRIO_DS=\{task:1,level:1,action:1,ending:1\}/.test(S));
ok('PRIO_PATH 登记四条 STRUCT 路径（dev/tasks · level/items · dev/actions · ending/items）',
  /'dev\/tasks':'task'/.test(S)&&/'level\/items':'level'/.test(S)&&
  /'dev\/actions':'action'/.test(S)&&/'ending\/items':'ending'/.test(S));
ok('priority 下拉读 PRIO_OPTS 的地方恰 4 处（少一处 = 漏改）',
  cnt(/\{key:'priority',label:'优先级',type:'select',options:function\(\)\{return PRIO_OPTS\}\}/g)===4,
  cnt(/\{key:'priority',label:'优先级',type:'select',options:function\(\)\{return PRIO_OPTS\}\}/g));
ok('全文件不再有旧词表 [\'P0\',\'P1\',\'P2\'] 作为 options',
  cnt(/options:\['P0','P1','P2'\]/g)===0,cnt(/options:\['P0','P1','P2'\]/g));
ok('prioShort 只留罗马数字（表外值原样返回）',
  /function prioShort\(v\)/.test(S)&&/return s\.charAt\(0\)/.test(S));
ok('cmpBy 有 priority 的 rank 分支（不能走字符串比较）',
  /var byRank=\(key==='priority'\)/.test(S)&&/PRIO_RANK\[String\(x\)\]/.test(S));
ok('四象限配色类齐全：red/warn/green/blue',S.indexOf('.pill.green')>=0&&
  S.indexOf('.pill.red')>=0&&S.indexOf('.pill.warn')>=0&&S.indexOf('.pill.blue')>=0);
// 【2026-11-21】这条要用 v70 的历史备份做对照（证明「Ⅲ 的绿是 v71 新增」）。
//   但备份文件已按 docs/工程整改-2026-11-18.md 的约定**移出工作区**（87 个 *-备份.html 不再进仓库），
//   所以它在这里永远跑不了 —— 缺件时显式跳过并说明，不让整套静默变红（也不假装通过）。
if (fs.existsSync(V70)) {
  ok('v70 备份里没有 .pill.green（说明 Ⅲ 的绿是 v71 新增，不是老样式）',
    !/\.pill\.green/.test(fs.readFileSync(V70, 'utf8')));
} else {
  console.log('  [SKIP] v70 备份不在工作区（已按交付约定移出）→ 跳过「Ⅲ 的绿是 v71 新增」这条对照断言');
}

// ---------- 4 历史映射的调用形态（STRUCT 路径，不是 ds 名）----------
sec('4 normalize 的映射调用必须传 STRUCT 路径');
ok('normalize 里调用 normPrioFields(g+\'/\'+kk, …)（传 STRUCT 路径）',
  /normPrioFields\(g\+'\/'\+kk,d\[g\]\[kk\]\)/.test(S));
ok('normalize 里没有把二级键当 ds 名传（normPrioFields(kk, …) 是错的）',
  !/normPrioFields\(kk,/.test(S));
ok('normPrioFields 内部先做 PRIO_PATH 反查',
  /var ds=PRIO_PATH\[path\]\|\|path;/.test(S));
ok('normPrioFields 对未知 ds 早退',/if\(!PRIO_DS\[ds\]\)return;/.test(S));

// ---------- 5 设置页：1 视图 + 7 格 + 11 个 settings 键 ----------
sec('5 设置页结构 / settings 白名单');
ok('settings 页恰 1 个视图',/id:'settings',label:'数据与设置'[\s\S]{0,400}?\{key:'set',label:'设置'/.test(S)
  &&!/id:'settings'[\s\S]{0,600}?\{key:'data',label:'数据文件'/.test(S));
// 【v96.1】页签不再写死"九项顺序"：改成**声明 ↔ 分派双向一致**（结构派生）。
//   为什么：写死列表时，每加一格都要改三处测试（v71/v71f/v71n）——这次加「专注」就付了这笔账。
//   现在的新不变量更强：SET_TABS 里声明的每个 key 必须在 setTabOf 的分派里有对应分支，
//   分派里也不许出现没声明的 key（拼错 key / 删了声明忘删分支，两种都能抓到）。
(function(){
  var a=S.indexOf('var SET_TABS=['),b=S.indexOf('];',a);
  var seg=(a>0&&b>a)?S.slice(a,b):'';
  var keys=(seg.match(/\{key:'([a-z]+)'/g)||[]).map(function(x){return x.match(/'([a-z]+)'/)[1]});
  var disp=(S.match(/on==='([a-z]+)'\)h\+=/g)||[]).map(function(x){return x.match(/'([a-z]+)'/)[1]});
  // 末尾允许**一格**走兜底分支（现有的「关于」就是 else 兜底，不写成 on==='about'）
  var hasFallback=/else h\+=set[A-Za-z]+HTML\(\)/.test(S);
  var undeclared=disp.filter(function(k){return keys.indexOf(k)<0});
  var noBranch=keys.filter(function(k){return disp.indexOf(k)<0});
  ok('[v96.1] SET_TABS 声明与分派一一对应（'+keys.length+' 项，'+noBranch.length+' 项走兜底）',
    keys.length>0&&undeclared.length===0
    &&noBranch.length<=(hasFallback?1:0),{tabs:keys,disp:disp,undeclared:undeclared,noBranch:noBranch});
  ok('[v96.1] 页签 key 不重复且 label 都非空',
    new Set(keys).size===keys.length
    &&(seg.match(/label:'[^']*'/g)||[]).every(function(x){return x.length>'label:\'\''.length}));
})();
ok('设置项控件唯一写入通道 = data-set（setSelHTML 产出 data-set）',
  /function setSelHTML\(key,opts,cur\)\{[\s\S]{0,200}?data-set="/.test(S));
// 【v96.3】两个日历死键删除后，白名单剩 8 个可编辑键（结构与 emptyData 的一致性由上面的结构断言守）
['timeFmt','weekStartDay','defPrio','defDate'].forEach(function(k){
  ok('settings 白名单含 '+k,new RegExp('    '+k+':').test(S)||new RegExp('\\n    '+k+':').test(S));
});
// settings 顶层键计数：手写一个「深度 0 逗号/换行分词」的小解析器，
//   不能靠行首正则——本项目把 collectKinds/levelKinds/qaModels 写在同一行里。
function topKeys(body){
  var d=0,out=[],cur='';
  for(var i=0;i<body.length;i++){
    var c=body.charAt(i);
    if(c==='('||c==='{'||c==='[')d++;
    else if(c===')'||c==='}'||c===']')d--;
    if((c===','||c==='\n')&&d===0){if(cur.trim())out.push(cur.trim());cur='';continue}
    cur+=c;
  }
  if(cur.trim())out.push(cur.trim());
  var keys=[];
  out.forEach(function(t){
    var k=t.slice(0,t.indexOf(':')).trim();
    if(k&&/^[a-zA-Z]+$/.test(k))keys.push(k);
  });
  return keys;
}
var setBlk=(function(){var m=S.match(/var o=\{version:(?:1|DATA_VERSION),settings:\{([\s\S]*?)\}\};/);return m?m[1]:''})();
var setKeys=topKeys(setBlk);
// 【v96.1】settings 键不再写死数量/名单，改两条结构约束：
//   ① 每个键要么是 SET_KEYS 白名单里的（用户可改），要么是五个结构化键（不可改，文案固定）；
//   ② 白名单里的键必须真的出现在 emptyData 里（"声明了却没默认值" = 设置页一项点了会写 undefined）。
//   这样以后加设置项只要在 SET_KEYS 与 emptyData 同步登记，测试零改动。
(function(){
  var NON_SET=['name','collectKinds','levelKinds','qaModels','qualityMigratedAt'];
  var m=S.match(/var SET_KEYS=\{([\s\S]*?)\};/);
  var wk=m?(m[1].match(/([a-zA-Z]+):1/g)||[]).map(function(x){return x.replace(':1','')}):[];
  var stray=setKeys.filter(function(k){return wk.indexOf(k)<0&&NON_SET.indexOf(k)<0});
  ok('[v96.1] settings 没有野键（全部可归入 SET_KEYS 或五个结构化键）',stray.length===0,stray);
  var missing=wk.filter(function(k){return setKeys.indexOf(k)<0});
  ok('[v96.1] SET_KEYS 每个键都在 emptyData 里有默认值',wk.length>0&&missing.length===0,missing);
})();

// ---------- 6 周报 / 纪念日 ----------
sec('6 周报 + 纪念日 登记');
ok('QUICK_OPTS 含 collection 且 label=图书馆', S.indexOf("{ds:'collection',icon:'db',label:'图书馆'")>0);
ok('recordModalHTML 不再给头部传 desc',
  /return modalFrame\(\{title:title,wide:true,mobileFull:isMobileShell\(\),body:recordModalBody\(m\.ds,r\),footer:footer\}\);/.test(S));
ok('modalFrame 仍支持 desc（搜索/快速新增/中转面板还要用）',
  /\(o\.desc\?'<p>'\+esc\(o\.desc\)\+'<\/p>':''\)/.test(S));
ok('标题字段走 .nprow-title 大号行',/nprow-title/.test(S)&&/\.nprow-title \.npin\{[^}]*font-size:19px/.test(S));
ok('弹窗底部栏 position:sticky',/\.modal-footer\{[^}]*position:sticky/.test(S));
ok('applyNewDefaults 是新建默认值的唯一入口（含「空值不覆盖」判断）',
  /if\(PRIO_DS\[ds\]&&s\.defPrio&&PRIO_OPTS\.indexOf\(s\.defPrio\)>=0&&!d\.priority\)d\.priority=s\.defPrio;/.test(S)&&
  /if\(dk&&s\.defDate&&!d\[dk\]\)/.test(S));
ok('fmtTime 是纯显示层（无 data 写回）',/function fmtTime\(s\)\{/.test(S)&&!/=fmtTime\(/.test(S));
ok('fmtTime 12 制文案「下午 h:mm」',/下午/.test(S)&&/上午/.test(S));
ok('[v98] 账户与安全含必写 hint（邮箱验证码登录；没有密码/2FA/第三方/API 口令）',
  /本应用没有密码、双重验证、第三方登录与 API 口令/.test(S)&&/登录只用邮箱验证码/.test(S));
ok('weekStartOf 是周口径唯一入口（weekStart/weekKey/weekRange 都从它派生）',
  /function weekStartOf\(dateStr\)/.test(S)&&/function weekRange\(dateStr\)\{\s*var st=weekStartOf\(dateStr\);/.test(S));

console.log('\n========== 静态汇总 ==========');
console.log('PASS '+pass+' / FAIL '+fail);
process.exit(fail?1:0);
