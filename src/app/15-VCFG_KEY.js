// ===== VIEWCFG 视图级分组/排序配置（2026-10-11）=====
// 口径（务必与「不做」清单一致）：
//   · 这是**视图内配置**，不是导航维度 —— 时间维度仍只走「今日」一个入口，绝不进侧栏（层级模型不被架空）。
//   · 配置**不进 data**：它不是业务数据，且会被 normalize 的白名单抹掉；也不该随导出走
//     → 与外观偏好同策略，存独立 localStorage key。
// 【v85】升到 v2：v1 里的键是旧视图名（board / list / cal…），v85 全部改成「页前缀_key」。
//   不升版本的话，老配置会静默命中原先同名的新视图，用户会看到「我没配过这列」。
var VCFG_KEY='wb_xiren_vcfg_v2';
// 存储形状：{ "<viewKey>": {groupBy:'字段key'|'', sortBy:'字段key'|'', sortDir:'asc'|'desc',
//                          cols:null|['字段key',…], collapsed:{'组名':1}} }
// 【v77】新增三项，全部**可缺省**：老数据没有这三个键 → vcfgDefaults 补齐 → 零迁移。
//   cols  = 可见列及其顺序；null 表示「用视图自带的 view.cols」
//   collapsed = 表格分组折叠状态（按组名存，改分组字段时清空）
// 键用 **viewKey**（不是 pageId/viewKey 复合串）：viewKey 在全站唯一，且改动页面顺序不会丢配置。
// 防御性normalize：非法结构一律丢弃回落默认值，绝不让脏配置进渲染链。
function vcfgDefaults(){return{groupBy:'',sortBy:'',sortDir:'asc',cols:null,collapsed:{}}}
function loadVcfg(){
  var o={};
  try{
    var raw=localStorage.getItem(VCFG_KEY);
    if(raw)o=JSON.parse(raw)||{};
  }catch(e){return {}}
  if(Object.prototype.toString.call(o)!=='[object Object]')return {};
  // 【v109】列改版迁移标志：存在 VCFG JSON 里（不是新 localStorage 键，避免新增持久化点/S5 计数变化）。
  var migrated109=(o.__v109cols===1);
  var migrated114=(o.__v114sys===1);
  var migrated120=(o.__v120start===1);
  var out={};
  Object.keys(o).forEach(function(k){
    if(k==='__v109cols'||k==='__v114sys'||k==='__v120start')return;   // 迁移标志不是视图配置，单独保留
    var v=o[k];
    if(Object.prototype.toString.call(v)!=='[object Object]')return;
    var d=vcfgDefaults();
    if(typeof v.groupBy==='string')d.groupBy=v.groupBy;
    if(typeof v.sortBy==='string')d.sortBy=v.sortBy;
    // ⚠️ sortDir 只接受白名单两个值 —— localStorage 可被手改成任意字符串，直接透传会让比较器拿不到方向
    if(v.sortDir==='asc'||v.sortDir==='desc')d.sortDir=v.sortDir;
    // 【v77】cols / collapsed 的白名单校验。
    //   ⚠️ 这里最容易踩的坑：cols 若写成字符串会被**静默丢弃**，表现为「点了没反应」。
    //   所以只接受字符串数组，且逐项剔除非字符串；空数组视同 null（回落视图默认列）。
    if(Object.prototype.toString.call(v.cols)==='[object Array]'){
      var cc=v.cols.filter(function(x){return typeof x==='string'});
      if(cc.length)d.cols=cc;
    }
    if(v.collapsed&&Object.prototype.toString.call(v.collapsed)==='[object Object]'){
      var cl={};
      Object.keys(v.collapsed).forEach(function(bk){if(v.collapsed[bk])cl[bk]=1});
      d.collapsed=cl;
    }
    out[k]=d;
  });
  // 【v109】行动表默认列已改为 状态/优先级/类型/日期/所属任务/角色素质/备注：
  //   旧版本存过 cols 的用户会一直看到旧列（默认列根本不生效）。首次升级时，只要 act_tbl.cols 缺 note
  //   就视为旧默认列并清空；清空只发生在内存 + VCFG JSON 里的 __v109cols 标志，不新增 localStorage 写入点。
  //   标志随下一次 saveVcfg 落盘；之后用户自己删掉「备注」列不会被反复重置。
  if(!migrated109&&out.act_tbl&&out.act_tbl.cols&&out.act_tbl.cols.indexOf('note')<0)out.act_tbl.cols=null;
  out.__v109cols=1;
  // 【v114】关联月报改成系统字段：旧列配置里若还勾着 monthlyIds，一次性摘掉（默认隐藏）。
  //   只摘这一个键 —— 它是本次语义变化的字段；其他系统字段 v103 起就没有默认进列。
  if(!migrated114){
    Object.keys(out).forEach(function(k){
      var cfg=out[k];
      if(!cfg||!cfg.cols||Object.prototype.toString.call(cfg.cols)!=='[object Array]')return;
      cfg.cols=cfg.cols.filter(function(x){return x!=='monthlyIds'});
      if(!cfg.cols.length)cfg.cols=null;
    });
  }
  out.__v114sys=1;
  // 【v120】任务新增开始日期：已保存任务表列配置补上（新字段以前不存在，不算用户主动隐藏）
  if(!migrated120&&out.tsk_tbl&&out.tsk_tbl.cols&&out.tsk_tbl.cols.indexOf('startDate')<0)out.tsk_tbl.cols.push('startDate');
  out.__v120start=1;
  return out;
}
function saveVcfg(){
  try{localStorage.setItem(VCFG_KEY,JSON.stringify(ui.vcfg))}catch(e){pushErr('vcfg.save',e)}
}
// 取某视图的有效配置：**每次都经候选校验**——字段被改名/删除后自动回落，不会渲染到不存在的字段上。
function vcfgOf(view){
  var raw=ui.vcfg[view.key]||{};
  var gk=groupableKeys(view.ds),sk=sortableKeys(view.ds);
  var g=raw.groupBy, s=raw.sortBy;
  // 【v77】列配置同样逐键过校验：字段被删/改名后自动剔除，不会渲染到不存在的列上。
  //   全被剔光时回落 null（= 用视图默认列），而不是渲染一张只剩「名称」的空表。
  var cols=null;
  if(Object.prototype.toString.call(raw.cols)==='[object Array]'){
    var tk0=titleKeyOf(view.ds);
    var keep=raw.cols.filter(function(k){return k!==tk0&&!!fieldByKey(view.ds,k)});
    if(keep.length)cols=keep;
  }
  return {
    groupBy:(gk.indexOf(g)>=0)?g:'',
    sortBy:(sk.indexOf(s)>=0)?s:'',
    sortDir:(raw.sortDir==='desc')?'desc':'asc',
    cols:cols,
    collapsed:(raw.collapsed&&typeof raw.collapsed==='object')?raw.collapsed:{}
  };
}
function setVcfg(view,patch){
  var cur=vcfgOf(view),next={groupBy:cur.groupBy,sortBy:cur.sortBy,sortDir:cur.sortDir,
    cols:cur.cols,collapsed:cur.collapsed};
  Object.keys(patch||{}).forEach(function(k){next[k]=patch[k]});
  // 'off' = 用户选「不分组/不排序」→ 清空该项（而不是存一个魔法值）
  if(next.groupBy==='off')next.groupBy='';
  if(next.sortBy==='off')next.sortBy='';
  // 【v77】换了分组字段 → 旧的折叠状态按组名存，已经对不上了，一并清空（否则会出现"整组消失"的错觉）
  if(patch&&patch.groupBy!==undefined&&next.groupBy!==cur.groupBy)next.collapsed={};
  ui.vcfg[view.key]=next;saveVcfg();refreshAll();
}

// —— 可分组候选：从 SCHEMA 派生，**不硬编码字段名**（R3结构源单一）——
// 规则：① 排除 calc（派生值不可作分组依据）② 排除 textarea（按备注分组无意义）
//      ③ 排除 date（只给排序；「本周/本月」是另一套时间桶设计，不在本次范围）
//      ④ 只留离散值：select / tags / reqs
function groupableKeys(ds){
  return dsFields(ds).filter(function(f){
    if(f.calc)return false;
    if(f.type==='textarea')return false;
    if(f.type==='date')return false;
    return f.type==='select'||f.type==='tags'||f.type==='reqs';
  }).map(function(f){return f.key});
}
// —— 可排序候选：date / number / select / tags / 单值外键（排除 calc 与 textarea）
function sortableKeys(ds){
  return dsFields(ds).filter(function(f){
    if(f.calc)return false;
    if(f.type==='textarea')return false;
    return f.type==='date'||f.type==='number'||f.type==='select'||f.type==='tags'
      ||f.type==='money';   // 【v73·记账】金额按数值参与排序
  }).map(function(f){return f.key});
}

// —— 分组桶：三种模式（这是 groupHTML 原来只支持第一种时缺的能力）——
//  ① 单值（select / 单值外键）：按值分桶
//  ② 多值（tags / reqs 数组）：**一条记录进多个桶**（按主题分组时，一篇文章出现在它挂的每个主题下）
//  ③ 空值：归「未分组」桶 —— 绝不静默消失（原来未关联任务是靠 key='' 显示「未关联」，
//     换成分组字段后若不显式处理会把空值记录丢出列表）
function buildBuckets(rows,fk,ds){
  var f=fieldByKey(ds,fk);
  var multi=f&&(f.type==='tags'||f.type==='reqs');
  // 「空值」有两种含义，必须区分，否则会把合法选项误报成未分组：
  //   ① 该字段的选项表里**显式声明了空串项**（value:''）→ ''是真值，单独成桶
  //   ② 选项表里没有空串项（如 priority 只有 P0/P1/P2；合并后的 action.status 五态也不含空串）
  //      → '' ＝ 没填，归「未分组」
  // （历史上唯一的 ① 是旧 ACTION_STATUS 的 ''=正常推进，已随 2026-10-13 行动状态合并移除；机制保留备用）
  var emptyIsValue=false;
  if(f&&(f.type==='select')){
    emptyIsValue=fieldOpts(f).some(function(o){return o.value===''||o.value===null});
  }
  var buckets=[],index={};
  function bucket(key,label){
    var k=String(key);
    if(!index[k]){index[k]={key:k,label:(label==null?k:label),rows:[]};buckets.push(index[k])}
    return index[k];
  }
  rows.forEach(function(r){
    var v=r[fk];
    // ⚠️ 每条分支都必须把 r **推入桶内**：bucket() 只负责「取或建桶」，不干别的事。
    //    漏推的表现很隐蔽——分组标题和计数照样渲染（标题来自 b.label，计数来自 b.rows.length），
    //    只是每个桶都是 0 行，肉眼看「有分组」以为正常。
    if(multi&&isArr(v)&&v.length){
      v.forEach(function(one){bucket('id:'+one,groupLabel(ds,fk,one)).rows.push(r)});
      return;
    }
    if(isArr(v)){bucket('empty','未分组').rows.push(r);return}          // 空数组
    if(v===''||v==null){
      if(emptyIsValue)bucket('val:',labelOf(ds,fk,'')||'（空）').rows.push(r);
      else bucket('empty','未分组').rows.push(r);
      return;
    }
    // 单值：外键走fkName 显示父名；select 走 labelOf 显示选项文案
    var lb=fkName(fk,String(v));
    if(!lb)lb=labelOf(ds,fk,v)||String(v);
    bucket('val:'+String(v),lb).rows.push(r);
  });
  return buckets;
}
// 分组标题文案：外键 → 父记录名；tags → 主题/项名；select → 选项 label
function groupLabel(ds,fk,v){
  var n=fkName(fk,v);
  if(n)return n;
  var f=fieldByKey(ds,fk);
  if(f&&f.type==='select')return labelOf(ds,fk,v)||String(v);
  return String(v);
}

// —— 通用比较器工厂：把「按某字段排」变成可复用排序函数 ——
// 空值恒排最后（两个都空视为相等），与既有 rowsOf 的 DATE_F 排序口径一致。
function cmpBy(ds,key,dir){
  var f=fieldByKey(ds,key),rev=(dir==='desc')?-1:1;
  var kind=!f?'text':(f.type==='date'?'date':((f.type==='number'||f.type==='money')?'num':'text'));
  // 【v71·四象限】priority 不能再走字符串比较：'Ⅲ …' 的码位小于 'Ⅰ …'，字符串排会把
  //   「不重要紧急」排到「重要且紧急」前面。这里对**能在 PRIO_RANK 里查到**的值按 rank 数字比。
  //   ⚠️ 不在表内的历史自由值：落在「已知值之后、空值之前」（既没被丢弃，也不会污染四象限次序）。
  var byRank=(key==='priority');
  return function(a,b){
    var x=a?a[key]:null,y=b?b[key]:null;
    if(isArr(x))x=x.length?String(x[0]):'';
    if(isArr(y))y=y.length?String(y[0]):'';
    var xe=(x===''||x==null),ye=(y===''||y==null);
    if(xe&&ye)return 0;
    if(xe)return 1;                       // 空值恒最后，不受方向影响
    if(ye)return -1;
    var r=0;
    if(byRank){
      var rx=PRIO_RANK[String(x)],ry=PRIO_RANK[String(y)];
      var kx=(rx==null),ky=(ry==null);
      // ⚠️【v71 修复·降序时不翻转到最前】未知值（表外历史自由值，如手写 P9）与「空值」同策略：
      //   位置**不受方向影响** —— 永远排在四个已知值之后。若也乘 rev，降序会把 P9 翻到最前面
      //   （实测 ['Ⅰ','P9','Ⅳ',''] 降序会变 ["P9","Ⅳ","Ⅰ",""]，与「已知四值之后」的约定相反）。
      //   只有「两个都是已知值」时才按 rank 数字比并受方向影响。
      if(kx&&ky)return 0;                 // 两个都是历史自由值 → 视为相等（保持原相对顺序）
      if(kx)return 1;                     // 未知值恒排已知值之后（不乘 rev）
      if(ky)return -1;                    // 已知值恒排未知值之前（不乘 rev）
      return (rx-ry)*rev;                 // Ⅰ=1 → Ⅱ=2 → Ⅲ=3 → Ⅳ=4
    }
    if(kind==='num')r=Number(x)-Number(y);
    else {var sx=String(x),sy=String(y);r=(sx<sy)?-1:((sx>sy)?1:0)}
    return r*rev;
  };
}

// 由 STRUCT 派生：不再手写结构，杜绝漏改
var emptyData=function(){
  // 可自增类型的存储键必须在此给初值：normalize 用 Object.assign(空settings, 旧settings) 合并，
  // 若 emptyData 不带这个键，导入/加载后的 data.settings.<键> 会是 undefined，
  // 只能靠 kindListOf() 的兜底回落 —— 那样设置页「新增」写出的数组就丢掉了初始项。
  // 现覆盖三处：collectKinds（收藏类型 9 项）· levelKinds（关卡/任务/行动**共用池** 4 项）· qaModels（AI 模型 6 项）。
  // 【2026-10-13】dietTarget（热量目标）已删（用户要求）；
  // 【素质 v2】settings 现五键 = name / collectKinds / levelKinds / qaModels / qualityMigratedAt。
  //   qualityMigratedAt：「结局属性门槛按新分值重算」的一次性迁移标记（非空=已执行，幂等闸门）。
  // 【v71·设置页新增 6 键】5 键 → 11 键（时间格式 / 周起始日 / 周序号 / 节假日 / 新建默认优先级 / 新建默认日期）。
  //   ⚠️ normalize 的 settings 是**键级白名单**（Object.keys(b.settings) 派生的）：不加在这里 = 存了就丢。
  //     「关于」分区要显示的版本号走独立常量 APP_VERSION，不进 data（它属于程序而非用户数据）。
  //   ⚠️ normalize 的 settings 已改为**白名单式**（只保留本处声明的键）——删字段=真删，旧数据残留（如 dietTarget/actionKinds）加载即丢弃、保存不回写。
  var o={version:DATA_VERSION,settings:{name:APP_NAME,
    collectKinds:COLLECT_KINDS_INIT.slice(),levelKinds:LEVEL_KINDS_INIT.slice(),
    qualityMigratedAt:'',
    timeFmt:'24',          // '24' | '12'（12 制显示「下午 2:30」）
    weekStartDay:'mon',    // 'mon' | 'sun'（整站周口径的唯一开关）
    // 【v96.3】showWeekNo / showHoliday 两个日历开关已彻底删除（v93 删了日历视图，键留到本版）
    //   老数据里的这两个键由 normalize 的键级白名单丢弃，无需迁移代码
    defPrio:'',            // '' 或 PRIO_OPTS 之一（新建任务/关卡/行动/结局时预填）
    defDate:'today',       // 'today' | 'tomorrow' | ''（新建任务的截止日 / 行动的截止日预填）
    // 【v96·番茄钟】四个可配项：时长（分钟）+ 两条自动衔接开关
    pomoFocus:45,          // 5..180
    pomoRest:10,           // 1..60
    pomoAutoRest:1,        // 1 | 0：番茄结束后自动开始休息
    pomoAutoNext:1,        // 1 | 0：休息结束后自动开始下一个番茄
    reminderOn:'1',        // v134：首页行动提醒（应用内）
    reminderSystem:'0',    // v134：系统通知；默认关闭，开启时才申请权限
    reminderBackground:'0', // v135：Android 后台闹钟/Windows 托盘；默认关闭
    reminderAutostart:'0'  // v135：Windows 开机启动；默认关闭
  }};
  STRUCT.lists.forEach(function(k){o[k]=[]});
  Object.keys(STRUCT.groups).forEach(function(g){
    o[g]={};
    STRUCT.groups[g].forEach(function(k){o[g][k]=[]});
  });
  return o;
};

function seed(){
  var t=todayStr();
  var mp1=uid(),mp2=uid(),mp3=uid();
  // 【一期·第四步】链路演示所需 id：版本·任务·行动·习惯·打卡·选题·排期·主题·结局·成就
  var relId=uid(),tk1=uid(),tk2=uid(),tk3=uid(),hb1=uid(),hb2=uid();
  var tp1=uid(),tp2=uid(),tp3=uid(),enId=uid(),ac1=uid(),ac2=uid(),ac3=uid(),ac4=uid();
  // 【角色属性】三个默认核心属性 + 两个额外示例关卡（用于演示「关卡 → 属性」归属）
  var lv2=uid(),lv3=uid();
  // 【2026-10-12】创作侧链路 id：选题 → 排期 → 数据（迁移函数已删，关联直接由种子写入）
  var id1=uid(),id2=uid(),id3=uid(),id4=uid(),sc1=uid(),sc2=uid(),sc3=uid();
  // 【第二批·问答库】链路演示所需 id：一条收藏（供 qa.collectionIds 具名引用）
  var co1=uid();
  // 【第三批·复盘】链路演示 id：一条行动（挂日报）/ 一份日报 / 一份月报
  // ⚠️ 变量名 act1（不是 ac1）——  ac1 已被成就「初次通关」占用，重名会互相覆盖。
  var act1=uid(),dy1=uid(),mo1=uid();
  // 由 emptyData() 派生骨架：新增数据集自动获得空数组，无需在此手写，杜绝漏改
  var s=emptyData();
  s.media.platforms=[{id:mp1,name:'公众号'},{id:mp2,name:'小红书'},{id:mp3,name:'B 站'}];
  // 选题直接写 topicIds（主题外键数组）——原 idea.topic 自由字符串已随 migrateIdeaTopic() 一并删除
  s.media.ideas=[
    {id:id1,title:'用 AI 把一周的杂事变简单',platformId:mp1,topicIds:[tp1],stage:'写作中',note:'灵感来自朋友吐槽会议太多'},
    {id:id2,title:'30 岁转行做开发值不值',platformId:mp2,topicIds:[tp2],stage:'灵感',note:'评论区常被问到'},
    {id:id3,title:'我的桌面好物清单',platformId:mp3,topicIds:[tp3],stage:'已成稿',note:''},
    {id:id4,title:'三个免费素材网站推荐',platformId:mp2,topicIds:[tp1],stage:'已发布',note:''}];
  // 排期直接写 ideaId（对应选题）——原按标题回填已随 migrateMediaLinks() 删除
  s.media.schedule=[
    {id:sc1,title:'用 AI 把一周的杂事变简单',platformId:mp1,ideaId:id1,planAt:addDays(t,1),status:'待发布'},
    {id:sc2,title:'三个免费素材网站推荐',platformId:mp2,ideaId:id4,planAt:addDays(t,-2),status:'已发布'},
    {id:sc3,title:'本周读书分享',platformId:mp3,ideaId:'',planAt:addDays(t,5),status:'待发布'}];
  // 数据直接写 mplanId（对应排期）——同上
  s.media.stats=[
    {id:uid(),title:'三个免费素材网站推荐',platformId:mp2,mplanId:sc2,date:addDays(t,-2),views:3200,likes:186,comments:24,shares:41,fans:57},
    {id:uid(),title:'Excel 批量改名技巧',platformId:mp2,mplanId:'',date:addDays(t,-6),views:8700,likes:430,comments:52,shares:120,fans:143},
    {id:uid(),title:'我的第一支 vlog',platformId:mp3,mplanId:'',date:addDays(t,-9),views:1500,likes:64,comments:11,shares:9,fans:22}];
  // 关卡：三个关卡分别挂到「力量 / 头脑 / 魅力」三个核心属性，演示「关卡 → 属性」派生归属。
  s.level.items=[
    {id:relId,name:'v1.2',status:'doing',startDate:'',targetDate:addDays(t,5),endingId:enId,qualityId:'',note:''},
    {id:lv2,name:'体能与自律',status:'doing',startDate:addDays(t,-15),targetDate:addDays(t,30),endingId:enId,qualityId:'',note:''},
    {id:lv3,name:'公开表达',status:'plan',startDate:'',targetDate:addDays(t,45),endingId:'',qualityId:'',note:''}];
  // 任务 / 习惯挂到关卡 'v1.2'，形成完整链条
  // 【v71·四象限】种子直接写新词表的值；历史数据里的 P0/P1/P2 由 normalize 的 PRIO_OLD 一次性映射。
  s.dev.tasks=[
    // 【第三批·复盘】tk1 挂月报（演示 任务 → 月报 反向边）
    {id:tk1,title:'登录接口联调',priority:'Ⅰ 重要且紧急',due:t,status:'进行中',levelId:relId,monthlyIds:[mo1]},
    {id:tk2,title:'首页摘要卡组件',priority:'Ⅱ 重要不紧急',due:addDays(t,4),status:'待开始',levelId:relId},
    // 【第四批·素质口径】tk3 已完成且**未挂关卡** → 直挂 q2，作「直挂计数 +20」的演示
    {id:tk3,title:'旧版数据迁移',priority:'Ⅳ 不重要不紧急',due:'',status:'已完成',levelId:'',qualityId:''}];
  s.dev.actions=[
    // ⚠️ 种子数据不再写 order —— 字段已删除，即便旧数据里残留也会被 normalize 白名单抹掉
    // 【第三批·复盘】第一条具名 act1 并挂日报（演示 行动 → 日报 反向边）
    // 【行动状态合并·2026-10-13】done 布尔已删 → 状态直接写五态值（'已完成' / '推进中'）
    // 【第九批·第一回】dailyIds 已改 select 单值 → 种子同步写单值（normalize 的规整兜底兼容旧数组）
    {id:act1,name:'写登录页表单',taskId:tk1,status:'已完成',note:'',dailyIds:dy1},
    {id:uid(),name:'对接 /auth 接口',taskId:tk1,status:'推进中',note:''}];
  // 【第三批·复盘】日报 / 月报 / 番茄钟：演示 行动↔日报、任务/结局↔月报、行动→番茄钟 三条链路
  s.report.daily=[{id:dy1,date:addDays(t,-1),summary:'把登录页表单写完，顺手补了三条边界用例。'}];
  s.report.monthly=[{id:mo1,title:t.slice(0,7)+' 月度复盘',month:t.slice(0,7),summary:'这个月主线是「把杂事自动化」，进展顺利。'}];
  // 习惯 + 打卡：健身已连续打卡 3 天（饮食记录故意不挂关卡、不打卡，用于演示「未关联项」）
  s.habit.defs=[
    {id:hb1,name:'健身',status:'进行中',freq:'daily',levelId:relId,startDate:addDays(t,-10),target:1,unit:'次',note:''},
    {id:hb2,name:'饮食记录',status:'进行中',freq:'daily',levelId:'',startDate:addDays(t,-5),target:1800,unit:'大卡',note:''}];
  s.habit.logs=[
    {id:uid(),habitId:hb1,date:addDays(t,-2),value:1,note:''},
    {id:uid(),habitId:hb1,date:addDays(t,-1),value:1,note:''},
    {id:uid(),habitId:hb1,date:t,value:1,note:''}];
  // 主题库 + 笔记 + 收藏：topicIds 走 fk 模式（子表持有数组外键），反链同时覆盖 笔记 / 收藏
  s.content.topics=[
    {id:tp1,name:'效率工具',desc:'提效 / 自动化 / AI'},
    {id:tp2,name:'职场成长',desc:'职业发展与转型经验'},
    {id:tp3,name:'自我管理',desc:'习惯 / 时间 / 精力'}];
  // 【v124】AI 模型独立数据集（原 settings.qaModels 类型池迁出）
  s.content.models=QA_MODELS_INIT.map(function(nm){
    var v={DeepSeek:'深度求索',Kimi:'月之暗面',豆包:'字节跳动',通义:'阿里云',GPT:'OpenAI',Claude:'Anthropic'}[nm]||'';
    return {id:uid(),name:nm,vendor:v,url:'',note:''};
  });
  // 【v99】笔记：kind 进第一行（看板按它分列）、三个关联单选、新增「关联图书馆」
  s.content.notes=[
    {id:uid(),title:'Rollup 链路笔记',kind:'方法',body:'父项汇总随子项增删而变，删除子项后父项数字回落。',createdAt:addDays(t,-2),topicIds:tp1,collectionId:co1,ideaIds:id1},
    {id:uid(),title:'面试复盘',kind:'想法',body:'把项目讲成故事。',createdAt:addDays(t,-5),topicIds:tp2,collectionId:'',qaIds:''}];
  // 【v99】来源库示例：出版社 / 期刊 / 公众号 / 网站各一条（收藏的「来源」多选指向这里）
  var sr1=uid(),sr2=uid(),sr3=uid(),sr4=uid();
  s.content.sources=[
    {id:sr1,name:'中信出版社',kind:'出版社',url:'',note:''},
    {id:sr2,name:'三联生活周刊',kind:'期刊',url:'',note:''},
    {id:sr3,name:'少数派',kind:'公众号',url:'https://sspai.com',note:''},
    {id:sr4,name:'腾讯视频',kind:'网站',url:'https://v.qq.com',note:''}];
  // 【收藏合并】原 books + watch 已并入 s.content.collection（同表不同 kind），此处不再单独播种。
  // 示例覆盖：书 / 电影 / 剧集 / 番剧 / 纪录片 / 综艺 + 四种状态，演示统一口径。
  // 【v99】进度 = 总项/完成项两个数字（原自由文本已拆掉）；「参考文献」演示 A→B 后 B 自动出现「引证文献」。
  var coDeep=uid();
  s.content.collection=[
    {id:uid(),name:'漫长的季节',kind:'剧集',status:'进行中',total:12,done:8,rating:9,topicIds:[tp3],finishedAt:'',pubIds:[sr4],note:''},
    {id:uid(),name:'沙丘 2',kind:'电影',status:'已完成',rating:8.5,topicIds:[],finishedAt:'',pubIds:[sr4],note:''},
    {id:uid(),name:'咒术回战 第二季',kind:'番剧',status:'未开始',rating:'',topicIds:[],finishedAt:'',pubIds:[],note:''},
    {id:uid(),name:'地球脉动',kind:'纪录片',status:'已完成',rating:10,topicIds:[tp1],finishedAt:'',pubIds:[],note:''},
    {id:uid(),name:'某档综艺',kind:'综艺',status:'已放弃',done:3,rating:5,topicIds:[],finishedAt:'',pubIds:[],note:'不太对胃口'},
    // 【第四批·素质口径】收藏直挂 q2 仅作**归属关联**演示（行动/收藏不参与数值累加）
    {id:co1,name:'卡片笔记写作法',kind:'书',status:'进行中',total:12,done:4,rating:8.5,topicIds:[tp1],qualityId:'',finishedAt:'',pubIds:[sr1],refIds:[coDeep],note:''},
    {id:coDeep,name:'深度工作',kind:'书',status:'已完成',rating:9,topicIds:[tp3],finishedAt:'',pubIds:[sr1],note:''}];
  // 【第二批·问答库】一条记录演示四个关联（主题 tp1 / 选题 id1 / 图书馆 co1 / 关卡 relId）；
  // model 取 QA_MODELS_INIT 初始值之一，保证下拉里能选中（不是孤儿值）。
  s.content.qa=[{id:uid(),title:'如何把一周杂事自动化',question:'有哪些适合个人自用的自动化方案？',model:'DeepSeek',
    // 【2026-10-28】body（回答）字段已删；四关联改单值下拉；新增网页链接与关联任务。
    // 网页链接**默认留空**：用户要自己填「已保存在笔记里的那个答案」的地址，示例不该预填假地址。
    taskId:tk1,
    topicIds:tp1,ideaIds:id1,collectionIds:co1,levelIds:relId,createdAt:addDays(t,-1)}];
  // 结局双关联：levelIds（关联关卡）+ achievementIds（关联成就）+ qualityReqs（属性门槛）
  s.ending.items=[
    // 【第三批·复盘】enId 挂月报（演示 结局 → 月报 反向边）
    {id:enId,name:'成为独立开发者',vision:'用作品换自由',year:2027,status:'进行中',levelIds:[relId],qualityReqs:[],yearlyIds:[],note:''}];
  // 成就：满足 condType + threshold 时由 evalAchieve 自动解锁
  s.achieve.items=[
    {id:ac1,name:'初次通关',desc:'通关 1 个关卡',condType:'关卡通关数',threshold:1,rarity:'普通',unlocked:false,unlockTime:''},
    {id:ac2,name:'坚持一周',desc:'任一习惯连续打卡 7 天',condType:'连续打卡',threshold:7,rarity:'稀有',unlocked:false,unlockTime:''},
    {id:ac3,name:'打卡达人',desc:'累计打卡 30 次',condType:'打卡累计',threshold:30,rarity:'史诗',unlocked:false,unlockTime:''},
    {id:ac4,name:'任务收割机',desc:'完成 3 个任务',condType:'任务完成数',threshold:3,rarity:'稀有',unlocked:false,unlockTime:''}];
  // 【v123】示例属性名已删除；属性类别固定为 力量 / 头脑 / 魅力，由用户创建属性记录。
  s.quality.items=[];
  // 打示例标记：同样由 STRUCT 派生（新增的空数据集自动跳过）
  STRUCT.lists.forEach(function(k){s[k].forEach(function(x){x.sample=true})});
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(k){s[g][k].forEach(function(x){x.sample=true;ensureRecordMeta(k,x)})});
  });
  // 【v94】记账模块已整块删除：内建账本 / 账户 / 分类 / 示例流水整段移除。
  return s;
}

// 【v76·记账自举】把「账本 / 账户 / 内建分类」补进任意 data 对象（幂等，有则不补）。
//
// 为什么必须单独有这么一个函数：
//   这三样是模块可用的前提 —— 没有账户，流水.accountId 必填无从满足，「记一笔」的三个下拉
//   全是空的，模块等于不可用。但它们原先只写在 seed() 里（随示例数据一起播种），
//   而 emptyData() 本身不含。于是两条正常路径都会造出「0 账户」的死锁：
//     ①「清空全部数据」→ clearAll() 直接用 emptyData()
//     ② 云同步拉到一个空文档 / 导入一份空数据 → normalize() 只按白名单搬运，不补结构
//   2026-11-11 真机现场：手机上账户 / 分类 / 账本全空，用户以为「下拉坏了」，实际是库是空的。
//
// 只补空缺、不动已有：有账本但没账户时只补一个「现金」，不会覆盖用户自己的配置。
