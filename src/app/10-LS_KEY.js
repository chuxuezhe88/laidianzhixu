
(function(){
'use strict';

var LS_KEY='wb_xiren_data_v1';
// 【2026-10-28·偏好收敛】外观与主题各只剩一个选项（用户拍板）：
//   · 外观：固定 Notion 笔记 —— 流光玻璃已删除，'wb_xiren_appearance_v1' 这个键**不再读写**；
//   · 主题：只有深色 —— 浅色 / 跟随系统删除，'wb_xiren_theme_v1' 这个键**不再读写**。
//   两个老键若在用户机器上残留，属于「残留键不可见」：不迁移、不清除、不影响渲染。
var DEVID_KEY='wb_xiren_devid_v1';             // 设备号（独立于 data，不入数据层，非同步元数据）

// 【S1.1】设备短前缀：id 前置 4 位设备号，避免跨端碰撞；旧 id 无前缀不重写（重写会断外键）。
var DEV_PREFIX=(function(){
  try{
    var v=localStorage.getItem(DEVID_KEY);
    if(!v){v=Math.random().toString(36).slice(2,6);localStorage.setItem(DEVID_KEY,v)}
    return v;
  }catch(e){return 'locl'}
})();

// 【S1.2】记录级元数据：updatedAt=毫秒时间戳，deletedAt=墓碑（''=存活）。
// 二者是「记录身份」的一部分，不是属性值 → 不破坏"纯派生"原则（派生的是 qualValue 角色素质数值）。
// ⚠️ 任何新增/编辑记录的地方都必须走 touch()/tomb()，否则同步无法判别哪一端更新。
function nowMs(){return Date.now()}
function touch(rec){if(rec){if(!createdDateOf(rec))rec.createdAt=todayStr();rec.updatedAt=nowMs();if(rec.deletedAt==null)rec.deletedAt=''}return rec}
function tomb(rec,on){if(rec){rec.deletedAt=on?nowMs():'';rec.updatedAt=nowMs()}return rec}
function isGone(rec){return !!(rec&&rec.deletedAt)}

var STCOLOR={'已完成':'ok','已验证':'ok','已发布':'ok','看完':'ok',
  '进行中':'warn','修复中':'warn','开发中':'warn','在看':'warn',
  '待开始':'gray','待修复':'gray','规划':'gray','想看':'gray','弃了':'gray','跳票':'gray',
  '已成稿':'purple','写作中':'purple','灵感':'gray','待发布':'warn',
  // 【行动状态合并·2026-10-13】五态着色：待办/暂停/放弃=灰（非活跃档）· 推进中=琥珀；已完成=ok（首行已有）
  '待办':'gray','推进中':'warn','暂停':'gray','放弃':'gray'};
// 【滴答式列表改造】勾选完成的状态映射（唯一权威定义）：勾上 → on，取消 → off。
// 完成态存 status 字符串的数据集走本表；habitlog 仍写 .done 布尔。
// 【2026-10-11 删待办/缺陷】bug 键随 SCHEMA.bug 一并删除；todayitem 走 .done 布尔，本就无需映射。
// 原 DEV_DONE_ST（单向）与 DEV_DONE_OPTS 均为零引用死常量，已收敛删除，杜绝"改一处漏一处"。
// 【2026-10-13 行动状态合并】action 的完成态由 done 布尔并入唯一的「状态」字段 → 登记进本表；
// off 值**必须落在 STATUS 选项表内**（'待办' 是五态之一），否则取消勾选会写出无法在下拉中选中的值。
var DONE_MAP={
  task:{on:'已完成',off:'待开始'},
  action:{on:'已完成',off:'待办'},
  habit:{on:'已完成',off:'进行中'},
  release:{on:'已发布',off:'规划'},
  collection:{on:'已完成',off:'未开始'},
  ending:{on:'已达成',off:'进行中'}
};
// 【v71·优先级四象限】用户拍板：优先级统一为「重要/紧急」两轴四象限，取代旧 P0/P1/P2 三档。
//   ⚠️ 这组常量**必须定义在 SCHEMA 之前**（本项目踩过「常量定义在内核处导致 desc 渲染 undefined」的坑）：
//     SCHEMA 四个数据集的 priority 字段直接读 PRIO_OPTS，PAGES 的 desc 在对象字面量求值时也可能读到。
//   · Ⅰ 重要且紧急 → 红（马上做）· Ⅱ 重要不紧急 → 琥珀（排期做）
//   · Ⅲ 不重要紧急 → 绿（能快就快）· Ⅳ 不重要不紧急 → 蓝（有空再说）
//   顺序 = 四象限标准顺序，也是下拉顺序与排序位次（PRIO_RANK）。
var PRIO_OPTS=['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'];
var PRIO_COLOR={'Ⅰ 重要且紧急':'red','Ⅱ 重要不紧急':'warn','Ⅲ 不重要紧急':'green','Ⅳ 不重要不紧急':'blue'};
var PRIO_RANK={'Ⅰ 重要且紧急':1,'Ⅱ 重要不紧急':2,'Ⅲ 不重要紧急':3,'Ⅳ 不重要不紧急':4};
// 历史值一次性映射表（P2 = 不重要不紧急 是用户 2026-10-31 确认的口径）：
//   映射后不再命中本表 → 幂等，无需 marker、无需迁移标记字段。
var PRIO_OLD={'P0':'Ⅰ 重要且紧急','P1':'Ⅱ 重要不紧急','P2':'Ⅳ 不重要不紧急'};
// 带 priority 字段的四个数据集（SCHEMA 里唯一持有该字段的地方；applyNewDefaults 按 ds 名查本表）。
var PRIO_DS={task:1,level:1,action:1,ending:1};
// STRUCT 路径 → ds 名的反查表：normalize 遍历的是 **STRUCT 的键**（dev/tasks、level/items…），
//   不是 ds 名。没有这张表，历史值映射会「一次都不命中」——**静默失效**（本项目最怕的那种 bug）。
var PRIO_PATH={'dev/tasks':'task','level/items':'level','dev/actions':'action','ending/items':'ending'};
// pill 文案只留罗马数字（四字全称放进 title 属性）：'Ⅰ 重要且紧急' → 'Ⅰ'。
// 不在表内（历史自由值 / 用户手填）→ 原样返回，保住可读性，绝不静默改数据。
function prioShort(v){
  if(v==null)return '';
  var s=String(v);
  if(!PRIO_OPTS.some(function(x){return x===s}))return s;
  return s.charAt(0);
}
// 应用版本号：此前版本号只活在注释里（对话里说 v70 而界面无从查证）。
// 放在「关于」分区展示，也是排查「用户说的是哪一版」的唯一权威。
var APP_VERSION='v135';
// 产品名：用户看得见的名字只有一个来源，其余位置一律引用它。
//   ⚠️ 静态首帧（<title> / 侧栏 DOM 字面量）引用不到常量，必须写死并靠 data.js 的一条
//      「字面量 === APP_NAME」断言锁住 —— 否则改了常量 title 会永久停在旧名
//      （refreshAll 只刷侧栏，不刷 <title>）。
//   ⚠️ 技术标识**不随改名变**：localStorage 键 wb_xiren_*、IndexedDB wb_xiren_fs、
//      applicationId / 包名 / bundleName、主文件名 工作生活台.html —— 改一个就丢数据或让测试全挂。
var APP_NAME='来点秩序';
// 更名前的默认显示名：只用于一次性迁移比对，不要用它渲染任何东西。
var APP_NAME_LEGACY='我的工作生活台';
// 【滴答式列表改造】行内快捷输入条支持的字段名（按数据集主字段）；缺省用 quickAddField 兜底。
var QUICKADD_SKIP={habitlog:1,daily:1,pomodoro:1};
// 【v99】来源库的三种常见出处（值即显示名，与 BILL_ACCT_KINDS 同口径；可自行扩展新类型不做枚举校验）
var SOURCE_KINDS=['出版社','期刊','公众号','网站','其他'];
var QUICKADD_PH={task:'任务',release:'版本',habit:'习惯',action:'行动',level:'关卡',qa:'问答',monthly:'月报',source:'来源'};
var IDEA_STAGES=['灵感','写作中','已成稿','已发布'];
var PLAN_STATUS=['待发布','已发布','跳票'];
// 【收藏合并·2026-10-11】原 WATCH_KINDS / WATCH_STATUS / BOOK_TYPES / BOOK_STATUS 四常量已废，
// 合并进统一收藏数据集 content.collection 后：
//   · 类型 kind  → 可由用户自扩展，选项存 data.settings.collectKinds（**不硬编码**），
//     故这里只保留 COLLECT_KINDS_INIT 作为「首次初始值」，运行期一律走 collectKindOpts()。
//   · 状态 status → 用户 2026-10-11 拍板统一为通用进度口径（读物/影音不再各用一套词）。
var COLLECT_KINDS_INIT=['书','文章','课程','文档','电影','剧集','番剧','纪录片','综艺'];
// 【共用类型池·2026-10-13 用户拍板】关卡 / 任务 / 行动 三处的「类型」**共用同一份选项池**：
// 起步四项（科研/学习/生活/健康）、可自主添加（按单选处理）；在任一处（弹窗速加 / 设置页）新增或删除，
// 三处的下拉**即时同步显示**。池的唯一权威源 = data.settings.levelKinds（**不硬编码**），
// 运行期一律走 kindOptsOf('level'|'task'|'action','kind') —— 三条注册指向同一存储键，见 KIND_LISTS。
var LEVEL_KINDS_INIT=['科研','学习','生活','健康'];
// 【AI 模型·2026-10-12 用户确认口径】模型可自主添加（与收藏/共用类型池同款机制）；
// 初始 6 项为常见值；v124 起为「AI模型」独立数据集种子，不再走类型池。
var QA_MODELS_INIT=['DeepSeek','Kimi','豆包','通义','GPT','Claude'];
// 统一状态口径：用户 2026-10-11 拍板（想读/想看→未开始，在读/在看→进行中，读完/看完→已完成，弃读/弃了→已放弃）
var COLLECT_STATUS=['未开始','进行中','已完成','已放弃'];
// 【行动状态合并·2026-10-13 用户拍板】原「是否完成（done 布尔）」+「推进状态（只存暂停）」合并为
// 单一「状态」字段，五态：待办 / 推进中 / 暂停 / 已完成 / 放弃。
//   · 完成态唯一判定 = status==='已完成'（action 已登记进 DONE_MAP，勾选框双向写这一字段）
//   · 「放弃」= 终止归档（不进今日待办、不计「未完成」）；与「暂停」（主动搁置、可恢复）语义不同、必须分开
//   · 空串仅代表旧数据未迁移（建设期数据可全清、不留迁移函数）；新建记录由 newDef 写 '待办'
var ACTION_STATUS=['待办','推进中','暂停','已完成','放弃'];
// 【一期·1.4】新增数据集的选项常量
var LEVEL_STATUS=[{value:'plan',label:'规划'},{value:'doing',label:'进行中'},{value:'done',label:'已通关'},{value:'放弃',label:'放弃'}];
// 【一期·1.6】关卡看板推进映射：规划 → 进行中 → 已通关（到顶返回空串，不显示推进按钮）
var LEVEL_NEXT={plan:'doing',doing:'done'};
// 【2026-10-13 任务看板】任务推进链：待开始 → 进行中 → 已完成。
// status 直接是中文值（SCHEMA.task），next 即中文文案；onClick 'adv' 的 task 支线与 boardHTML 共用。
var TASK_NEXT={'待开始':'进行中','进行中':'已完成'};
// 【第九批·第一回·2026-10-16】行动看板推进链：待办 → 推进中 → 已完成。
// 「暂停 / 放弃」刻意不入链——它们是搁置 / 终止，不是流水线式推进；链末端无 next → 不渲染按钮。
// ⚠️ 推进到「已完成」时补写完成日期（与勾选框联动同口径，见 setDone 与 adv 支线）。
var ACTION_NEXT={'待办':'推进中','推进中':'已完成'};
// 【v111】习惯频率：日/工作日/周末/自定义周几/每隔 N 天/每周 N 次/每月固定日；weekly 为旧值兼容。
var HABIT_FREQ=[{value:'daily',label:'每天'},{value:'workday',label:'工作日'},{value:'weekend',label:'周末'},
  {value:'custom',label:'每周指定几天'},{value:'everyN',label:'每隔 N 天'},
  {value:'weeklyN',label:'每周 N 次'},{value:'monthly',label:'每月固定日'},
  {value:'weekly',label:'每周一次（旧）'}];
var WEEKDAY_OPTS=[{value:'1',label:'周一'},{value:'2',label:'周二'},{value:'3',label:'周三'},{value:'4',label:'周四'},
  {value:'5',label:'周五'},{value:'6',label:'周六'},{value:'7',label:'周日'}];
// 【v78·习惯增进】四态判定（见 docs/习惯增进-设计方案.md）：
//   绿=按计划关机 / 黄=拖了但睡前关了 / 红=没关或关机又开 / 灰=请假（单独统计，不算红也不算达标）
//   ⚠️ 顺序即语义：判定与统计都按这个顺序取档，不要重排。
// 【第十批·2026-10-19】作息表的适用日：决定「今日适用」标记与侧栏徽标统计口径。
//   '自定义' 不参与自动判定（不显示今日适用）——留给用户自己判断的兜底档。
// 【第十一批·2026-10-21】新增「法定工作日 / 非法定工作日」：按国务院放假安排判定（含调休上班日）。
//   ⚠️ 旧档「工作日 / 周末」语义保持不变 —— 仍只看周几，不处理节假日与调休。
// 【第十一批】2026 年国务院放假安排：法定节假日 + 调休上班日。
// 仅内置 2026；其他年份无数据 → isStatutoryWorkday 回落周一至周五。
var STAT_HOLIDAYS_2026=['2026-01-01','2026-01-02','2026-01-03',
  '2026-02-15','2026-02-16','2026-02-17','2026-02-18','2026-02-19','2026-02-20','2026-02-21','2026-02-22','2026-02-23',
  '2026-04-04','2026-04-05','2026-04-06',
  '2026-05-01','2026-05-02','2026-05-03','2026-05-04','2026-05-05',
  '2026-06-19','2026-06-20','2026-06-21',
  '2026-09-25','2026-09-26','2026-09-27',
  '2026-10-01','2026-10-02','2026-10-03','2026-10-04','2026-10-05','2026-10-06','2026-10-07'];
var STAT_WORKDAYS_2026=['2026-01-04','2026-02-14','2026-02-28','2026-05-09','2026-09-20','2026-10-10'];
// 【v86·2026-11-16】2027 年表：国办发明电〔2026〕10 号（2026-11-05 发布）。
//   29 个节假日 + 5 个调休上班日；端午 / 中秋均为周三单日、不调休，故总数比 2026 少 4 天。
//   ⚠️ 只追加数据、**不动 isStatutoryWorkday 与派生写法** —— 这是刻意选择：
//      改函数或改「按年遍历」的通用结构会牵动 data.js 六条派生断言与 port24 的全年 oracle，
//      属于「为省 2 行代码换一次返工」。每年补表就是加两个数组 + 两行派生。
var STAT_HOLIDAYS_2027=['2027-01-01','2027-01-02','2027-01-03','2027-02-05','2027-02-06','2027-02-07',
  '2027-02-08','2027-02-09','2027-02-10','2027-02-11','2027-02-12','2027-02-13',
  '2027-04-03','2027-04-04','2027-04-05','2027-05-01','2027-05-02','2027-05-03',
  '2027-05-04','2027-05-05','2027-06-09','2027-09-15','2027-10-01','2027-10-02',
  '2027-10-03','2027-10-04','2027-10-05','2027-10-06','2027-10-07'];
var STAT_WORKDAYS_2027=['2027-01-31','2027-02-14','2027-05-08','2027-09-26','2027-10-09'];
// O(1) 查询：日期字符串 → 1（不做真值判断，避免被原型链上的键误导）
var STAT_HOLIDAY_MAP={},STAT_WORKDAY_MAP={};
STAT_HOLIDAYS_2026.forEach(function(d){STAT_HOLIDAY_MAP[d]=1});
STAT_WORKDAYS_2026.forEach(function(d){STAT_WORKDAY_MAP[d]=1});
STAT_HOLIDAYS_2027.forEach(function(d){STAT_HOLIDAY_MAP[d]=1});
STAT_WORKDAYS_2027.forEach(function(d){STAT_WORKDAY_MAP[d]=1});
// 某天是否「法定工作日」：调休上班日优先 → 法定节假日 → 其余按周一至周五。
//   date 省略（空 / '' / undefined）时取今天。
function isStatutoryWorkday(date){
  var d=date||todayStr();
  if(STAT_WORKDAY_MAP[d])return true;   // 调休上班优先
  if(STAT_HOLIDAY_MAP[d])return false;
  var wd=parseDay(d).getDay();
  return wd>=1&&wd<=5;
}
// 【角色素质 · 派生权重】任务 10 / 关卡 100；习惯打卡不计分。
// 只覆盖 2 个计分数据集；行动 / 收藏 / 习惯 / 内容 / 成就 一律不计分。
var QUAL_WEIGHT={task:10,level:100};
// 【每日行动力 · 番茄钟上限】1 条 pomodoro 记录 = 1 个番茄钟；只看 date。
// 当天 >8 个 → 当天完成的所有任务与关卡都不计分（纯派生，删番茄记录后分数自动恢复）。
var POMO_CAP=8;
// 【角色素质 · 六档】D / C / B / A / S / S+，每档差值 QUAL_TIER_STEP，无底分。
// ⚠️ 档位阈值**只允许**出现在 QUAL_TIER_STEP；UI 文案一律引用本常量，不得写死数字。
// ⚠️ 这两个常量必须定义在 SCHEMA / PAGES **之前**（那两处对象字面量在求值时就读取它们）。
var QUAL_TIERS=['D','C','B','A','S','S+'];
var QUAL_TIER_STEP=1000;
var ACHIEVE_RARITY=['普通','稀有','史诗','传说'];
// 【一期·第四步】成就自动判定可选条件（与 evalAchieve 的 ACHIEVE_COND 一一对应）
var ACHIEVE_CONDS=['关卡通关数','关卡数','连续打卡','打卡累计','任务完成数','行动完成数','习惯数','笔记数','结局达成数'];
var ENDING_STATUS=['展望','进行中','已达成','已搁置','放弃'];


// 【唯一结构表】架构级防腐：集中描述「顶层数组」与「分组 → 组内数组」两组结构。
// emptyData() / seed() / clearSample() / normalize() 全部由它派生，
// 从根上消灭「四处各硬编码一份、漏改一处 → undefined.forEach → 整页白屏」的隐患。
// 【一期·1.4】新增 10 个数据集（顶层路径见左）：
//   level.items 关卡 · dev.actions 行动 · habit.defs 习惯 · habit.logs 打卡
//   achieve.items 成就 · ending.items 结局 · quality.items 角色素质
//   content.collection 收藏 · content.notes 笔记 · content.topics 主题
// 【2026-10-12 铲平历史迁移包袱】应用处于建设/测试期、用户数据可全部清除，
//    原先为兼容旧数据而保留的「迁移源占位键」**已全部移除**（键就是键，不为迁就旧文件而留）：
//    lists.today（今日待办）· dev.bugs（缺陷）· content.books（读物）· 整个 game 组（影音 watch）。
//    对应的 6 个 migrateXxx() 迁移函数与全部挂载点也已删除 —— 代码回到「结构怎么变就怎么变」的干净状态。
//    ⚠️ 铁律仍然有效：删任何键前必须先清完它的**所有 data.<路径> 直接点引用**
//    （.filter/.forEach/.push/.length 不走 dsList() 兜底），否则 undefined → 整页白屏。
var STRUCT={
  // 【第八批·2026-10-15】memo（快速备忘）数据集整套删除：视图 / 快速操作入口已先删，
  // 本次连数据集一起删（STRUCT.lists / 种子 / SCHEMA 外的全部引用点 / 同步 / 手机白名单）。
  // ⚠️ 顶层数组由本表派生（emptyData / seed / normalize / clearSample / 记录总数 / 同步路径），
  //    删键即全链路消失；旧数据文件里的 memo 顶层键会被 normalize 的**数据集级白名单**静默丢弃。
  lists:[],
  groups:{
    media:['platforms','ideas','schedule','stats'],
    dev:['tasks','releases','actions'],
    // 【第八批·2026-10-15】fitness 组（身体数据 body）已整体删除
    level:['items'],
    habit:['defs','logs'],
    // 【第十批·2026-10-19】作息：多张作息表 + 表内时段（plans 为父、items 持 planId 外键）。
    //   与 habit 的关系是「时段可选挂一个习惯」（items.habitId → habit.defs），不是习惯的子表。
    achieve:['items'],
    ending:['items'],
    quality:['items'],
    content:['collection','notes','topics','qa','sources','models'],
    // 【第三批·复盘】日报 / 月报 / 番茄钟（emptyData/seed/normalize 均由 STRUCT 派生）
    // 【v116】周报已删除：日报 / 月报 / 年报 / 番茄钟（组内顺序 = 复盘页视图顺序）
    report:['daily','monthly','yearly','pomodoro']
  }
};

function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function uid(){return DEV_PREFIX+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function pad(n){return n<10?'0'+n:''+n}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function todayStr(){return ymd(new Date())}
function parseDay(s){var p=String(s).split('-');return new Date(+p[0],+p[1]-1,+p[2])}
function addDays(s,n){var d=parseDay(s);d.setDate(d.getDate()+n);return ymd(d)}
// 【v71·一周从哪天起】设置项 weekStartDay 的唯一读取口。
//   ⚠️ 必须容错：weekKey 在 seed() 里就会用到，而那时 data 还是 null（boot 是 data=normalize(…||seed())）。
//   配置键名刻意叫 weekStartDay 而不是 weekStart —— 后者是本文件里早已存在的函数名。
function weekStartDayCfg(){
  var v=null;
  try{if(data&&data.settings&&data.settings.weekStartDay)v=data.settings.weekStartDay}catch(e){v=null}
  return v==='sun'?'sun':'mon';   // 缺省 / 非法值一律回落周一
}
// 某一天所在「周」的第一天（'YYYY-MM-DD'）。以 weekStartDay 为准：mon → 周一，sun → 周日。
//   ⚠️ 全站的周口径都从这里派生（weekStart / weekKey / weekRange / 仪表盘本周视图 / 周报周期），
//     不要在别处再写一遍 (getDay()+6)%7，否则「设置改了但某个视图没跟着变」。
function weekStartOf(dateStr){
  var d=dateStr?parseDay(dateStr):new Date();
  var w=weekStartDayCfg()==='sun'?d.getDay():(d.getDay()+6)%7;
  var x=new Date(d.getFullYear(),d.getMonth(),d.getDate());
  x.setDate(x.getDate()-w);
  return ymd(x);
}
function weekStart(){return weekStartOf('')}
// 【v71】周序号：返回 'YYYY-Www' 形式（如 '2026-W45'）。
//   · 周区间以 weekStartDay 为准（本周第一天的那个「桶」）
//   · 序号按 ISO 口径：取**桶内周四**所在的年/周（周四恒落在桶内：周一+3=周四，周日+3=周三），
//     因此同一桶内任意一天都得到同一个 key，且跨年周不会出现「12 月归到第 1 周」的重复。
//   · 供 ensureWeekReport（自动建周报）与复盘页周报视图的 newDef 共用 —— 只有这一处口径。
function weekKey(dateStr){
  var ws=parseDay(weekStartOf(dateStr));
  // 【v71 修复】取「桶内真正的周四」定 ISO 周号：周一桶 ws+3=周四 ✓；周日桶 ws+3 是**周三** ✗。
  //   用周三会让 2025-12-31 / 2026-01-01 的周日桶算出根本不存在的 2025-W53（2025 只有 52 个 ISO 周）。
  //   故周日桶取 ws+4（周四）。修后两天在两种口径下都得到 2026-W01。
  var off=(weekStartDayCfg()==='sun')?4:3;
  var thu=new Date(ws.getFullYear(),ws.getMonth(),ws.getDate()+off);
  var y=thu.getFullYear();
  var jan4=new Date(y,0,4);                                          // ISO：第 1 周必含 1 月 4 日
  var w1=new Date(jan4.getFullYear(),jan4.getMonth(),jan4.getDate()-((jan4.getDay()+6)%7)+3);
  var n=Math.round((thu-w1)/(7*86400000))+1;
  return y+'-W'+(n<10?'0'+n:''+n);
}
// 【v71】周区间：{start:'YYYY-MM-DD', end:'YYYY-MM-DD'}（周一→周日 / 周日→周六，随设置）。
function weekRange(dateStr){
  var st=weekStartOf(dateStr);
  return {start:st,end:addDays(st,6)};
}
// 【v71】只要周序号数字（日历「第 N 周」小字用）：'2026-W45' → 45。
function weekNoOf(dateStr){
  // 【v71】只为「日历每行首格的第 N 周」取数字，**刻意与 weekKey 同源**（不另算一套口径），
  //   所以 weekKey 的周四偏移修复会自动带到日历上 —— 两处周号永远一致。
  var k=weekKey(dateStr);
  return Number(k.slice(k.indexOf('-W')+2));
}
function fmtCN(s){var d=parseDay(s);var w='日一二三四五六'[d.getDay()];return (d.getMonth()+1)+'月'+d.getDate()+'日 · 周'+w}
function topDateStr(){var d=new Date();var w='日一二三四五六'[d.getDay()];return (d.getMonth()+1)+'月'+d.getDate()+'日 周'+w}
function mmdd(s){return s?String(s).slice(5):''}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function cut(s,n){s=String(s==null?'':s);return s.length>n?s.slice(0,n)+'…':s}
function money(n){return '¥'+Number(n||0).toLocaleString('zh-CN')}
function num(n){return Number(n||0).toLocaleString('zh-CN')}
