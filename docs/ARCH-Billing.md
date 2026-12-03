# 记账模块 系统设计 + 任务分解（v73）

| 项 | 内容 |
|---|---|
| 应用 | 《工作生活台》单文件 HTML（`工作生活台.html`） |
| 文档类型 | 增量系统设计（在 v72 冻结基线上纯新增一个模块） |
| 基线 | 520618 字节 / 8046 行（`wc -l`）/ 20 页 51 视图 / md5 `e24aadaca484976dccafc7ce59c1cae4` |
| 目标版本 | v73：**21 页 / 55 视图**（+1 页 +4 视图） |
| 上游文档 | `docs/PRD-Billing.md`（P0 12 条 / P1 8 条 / P2 5 条 / 不做 6 条 / 6 个决策已拍板） |
| 作者 | 架构师（高见远） |
| 编写日期 | 2026-11-04 |
| 修订 | rev3：3 个裁决点已拍板并入正文（截止态排除 / 真 FAB / dir 三行拦截），另含 **3 处对裁决的执行更正**（见文末附录） |
| 范围 | 本文只定落点与接口。**不改既有 20 页 / 51 视图的任何既有字段与行为**（PRD N6） |

> 行号全部为「编写时实测值」，标注为 `~1234`；改动后必然漂移，**以函数名为准**。

---

## 〇、代码事实核实（先更正三处简报与代码不一致的地方）

### 0.1 ⚠️ 更正一：不存在 `NATIVE_MODE`（这条简报需要修正）

全库 grep `NATIVE_MODE` / `nativeMode` / `NATIVE` → **0 命中**。v72 现行机制**没有**任何「type → 原生形态」映射表，实际是两段：

| 位置 | 形态 |
|---|---|
| `viewBodyHTML(p,v)` ~6304–6335 | 20 条 `if(v.type==='xxx')return xxxHTML(...)` 顺序链，**末条 `return tblHTML(v)`** ~6334 |
| `modeHTML(view,mode)` ~4284–4292 | 5 条形态分支，**末条 `return ''`**（这一条才是"脏值必须显形"） |

所以「未登记的 type 会回落到 table」这句话**结论对、机制名错**：真实的坑是 `viewBodyHTML` 的末条 `return tblHTML(v)`。它比 `modeHTML` 的 `return ''` 更危险 —— 因为 `return ''` 会白屏（显形），而 `tblHTML(v)` 会渲染出一张**看起来正常但语义完全错**的表格（静默）。设置页那次事故的形态与之同源：任何新 type 只要漏登记这一处，就会被当成表格。

**设计后果（已写进 T03/T05）**：`billflow` / `accountBal` / `billstat` / `books` 四个新 type 必须在 `viewBodyHTML` **末条 return 之前**各插一条分支，并加一条**顺序型断言**（新分支的 index 必须小于 `return tblHTML(v)` 的 index），而不是只断言"分支存在"。

### 0.2 ⚠️ 更正二：`listHTML` 不存在，v72 的「列表形态」就是 `groupHTML`

`modeHTML` ~4287：`if(mode==='list')return groupHTML(modeView(view,'list'));`。全库无 `function listHTML`。现有渲染器实测清单：

`tblHTML`(4616) · `groupHTML`(3719，兼列表形态) · `boardHTML`(4683) · `galleryHTML`(4751) · `calendarHTML`(5574) · `timelineHTML`(3777) · `orphanSetHTML`(3576) · `countdownHTML`(6286) · `routineHTML`(5485) · `qualityHTML`(3819) · `achieveHTML` · `reviewHTML` · `progressHTML` · `topicBackHTML` · `actionTodayHTML` · `dueTaskHTML` · `weekActionsHTML` · `todayCheckinHTML` · `weekHabitsHTML` · `focusHTML` · `customHTML`。

### 0.3 ⚠️ 更正三：设置页「数据概览」**不是**遍历派生的，是硬编码数组

| 函数 | 行 | 是否自动覆盖新数据集 |
|---|---|---|
| `setOverHTML()` | ~5959–5974 | ❌ **硬编码 23 项字面量数组**，新增 4 行必须手写 |
| `overviewMetrics('settings')` 的记录总数 | ~5061–5062 | ✅ 走 `STRUCT.lists` + `STRUCT.groups` 派生 |
| `setTotalRecs()` | ~5852–5856 | ✅ 走 `Object.keys(SCHEMA)` 派生 |
| `syncCountDoc()` | ~7839–7845 | ✅ 走 `STRUCT` 派生 |
| `emptyData` / `seed` / `normalize` / `clearSample` | 1275 / 1305 / 1448 / 1851 | ✅ 走 `STRUCT` 派生 |

结论：新增数据集的「概览」**只有 `setOverHTML` 一处要手改**，另外三处自动。

---

## 〇bis、必答的六处 + 附加登记：逐处代码实况

### A1. 结构表 `STRUCT`（~925–950）

```
groups:{
  media:['platforms','ideas','schedule','stats'],
  dev:['tasks','releases','actions'],
  level:['items'], habit:['defs','logs'],
  routine:['plans','items'],
  achieve:['items'], ending:['items'], quality:['items'],
  content:['collection','notes','topics','qa'],
  report:['daily','monthly','weekly','pomodoro'],
  countdown:['items']
}
```

- 现有 **11 个分组**；`lists:[]` 是**顶层数组**路径（当前为空）—— 用途见 A4。
- `billing` 作为**第 12 个分组**追加在 `countdown` 之后（组顺序不影响侧栏，侧栏由 `GROUPS` 决定，见 F）。
- 组内 4 键顺序 = 数据层顺序，**刻意让 `entries` 最后**（它是依赖另外三张表的子表，读日志时父在前更直观；且 `STRUCT` 派生顺序会影响 `syncCountDoc` 的累加顺序，无功能影响）。

### A2. 字段定义 `SCHEMA`（~1861–2142）——`type` 的全部取值与三处渲染分派

实测 `type` 取值只有 **9 种**：`text`(缺省) / `textarea` / `date` / `time` / `number` / `select` / `tags` / `reqs` / `url`（另有 `calc:function` 派生字段，不是 type）。

三处渲染分派（加一个 `money` 要动的是这里）：

| 场景 | 函数 | 行 | money 加入位置 |
|---|---|---|---|
| 编辑器（弹窗 / 详情面板） | `panelInput(ds,f,v,rec)` | ~6410–6511 | 在末行 `var ty=...`（~6509）**之前**插一条 `if(f.type==='money')` |
| 表格单元格 | `cellHTML(ds,f,r)` | ~4581–4615 | 在 `if(f.type==='number')`（~4611）**之前** |
| 手机端只读 | `roFieldHTML(ds,f,v)` | ~7939–7960 | 在 `else if(f.type==='select')` 链里补一条 |
| 写回 | `onChange` ~7199 / `onInput` ~7255 | 两处**同一行代码** | 抽 `billFieldVal(f,el)` 供两处共用 |
| 归一化 | `normalize` → `normSelectFields` ~1497 | 只有 select 有规整 | 新写 `normMoneyFields(ds,list)`，在 `normalize` ~1466 之后调用 |
| 图标 | `pickIcon(f)` | ~6400–6409 | 补 `if(f.type==='money')return 'chart'` |
| 可排序 | `sortableKeys(ds)` | ~1176–1182 | 补 `f.type==='money'`（`cmpBy` 的 kind 需映射为 `num`，~1242） |
| 可分组 | `groupableKeys(ds)` | ~1167–1174 | **不动**（只收 select/tags/reqs，money 天然被排除 ✅） |

### A3. `TITLE` + `DATE_F`

- `TITLE`（~2366–2374）：只有「有真名字段」的 ds 登记；无真名的走 `TITLEFN`（~2375–2380）。
- `DATE_F`（~2741–2756）：**唯一主日期**。语义是「排序 + 日历落格 + 逾期判定」三合一；记录类日期一律 `noDue:true` 排除逾期。

| ds | `TITLE` / `TITLEFN` | `DATE_F` |
|---|---|---|
| `ledger` | `TITLE.ledger='name'` | 不登记 |
| `account` | `TITLE.account='name'` | 不登记 |
| `billcat` | `TITLE.billcat='name'` | 不登记 |
| `entry` | `TITLEFN.entry`（派生：`备注 || 分类名 || '流水'` + 金额） | `entry:'date'` ✅ |

> `entry` 必须进 `DATE_F`：否则 `calFieldOfOk` ~4226 恒 false（日历形态置灰，PRD B-25 直接废掉），且 `rowsOf` 的默认排序拿不到主日期。

### A4. 云同步分型与路径映射 —— **结论：`billing` 与 `media` 同一条路径，无需恢复被删分支**

- `SYNC_TYPES`（~7387–7398）：键是 `'组/二级键'` 复合串，值 `A`/`B`。
- `SYNC_DSMAP`（~7403–7413）：路径 → 单数 ds（冲突副本取名用）。
- `syncMerge(base,local,remote)` ~7651–7673 **只遍历 `STRUCT.groups`**，末条注释明写「原顶层数组（lists）合并分支随 memo 数据集删除而移除」。`syncApplyChoices` 走 `syncArrByPath` ~7674，同时支持 `a/b` 与顶层 `a` 两种形态。

**核实结论**：`billing` 是**分组下的 4 个 list**（`billing/ledgers` 等），走的是 `STRUCT.groups` 循环 —— **与 `media` 组（platforms/ideas/schedule/stats）完全同一条路径**。v43 删 memo 时丢掉的只是**顶层数组**（`STRUCT.lists`）那条分支，与本模块无关。**不需要恢复任何被删代码。**

唯一真实风险：漏登记 `SYNC_TYPES` → `syncMerge` 里 `var t=SYNC_TYPES[p]; if(!t)return;` **静默跳过**（不报错、不提示）。data.js ~1016 有「全数据集必分型」逐路径断言，但该断言的路径清单是**手写数组**（~1011–1014），不包含新路径 —— 所以**必须同步追加 4 条，否则断言不会替我们发现漏登记**。

### A5. 空数据 / 种子 / 清空：`seed()` 有一个必须绕开的陷阱

- `emptyData()` ~1275–1303：`STRUCT.lists` + `STRUCT.groups` 双循环派生 → 新增分组自动得到空数组 ✅。`settings` 键需显式声明（白名单）。
- `seed()` ~1305–1446：先 `var s=emptyData()` 后逐数据集写字面量，**末尾 ~1441–1444 有一个无条件循环把 seed 里的每条记录打上 `sample=true`**：
  ```
  STRUCT.lists.forEach(function(k){s[k].forEach(function(x){x.sample=true})});
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(k){s[g][k].forEach(function(x){x.sample=true})});
  });
  ```
- `clearSample()` ~1851–1859：**清除口径就是 `x.sample` 一个布尔**，遍历由 `STRUCT` 派生：
  ```
  data[g][k]=data[g][k].filter(function(x){return !x.sample});
  ```

**所以「内建分类与日常账本属于种子而非示例」这条 PRD 要求，在本代码里的唯一实现方式**：把 billing 的种子写成**在 ~1444 那个循环之后**（`return s` 之前）—— 这样它天然不带 `sample`，`clearSample` 就不会清掉它。**不要**去改那个循环加例外判断（那会在"打标记"这一层开第二套规则，正是 PRD 6.2 反对的口径分裂）。

示例流水（3 条）反过来 —— 它**必须**带 `sample:true`（手写，不靠循环），才能被「清空示例数据」清掉。

### A6. 设置页「数据概览」

见 0.3：只有 `setOverHTML()` ~5960–5970 的硬编码数组要加 4 项。位置建议插在 `['纪念日',...]` 之后、`['自媒体平台',...]` 之前（与 `STRUCT.groups` 的组序大致同向），文案：`账本 / 账户 / 分类 / 流水`（与 PRD B-10 判据①的四行文字**逐字一致**）。

### B. 渲染与取数

**`rowsOf(view)`（~4341–4375）完整过滤链**（顺序即语义）：

```
liveList(view.ds)                          // ① 去墓碑
 → 页级 sel 多维（ui.filter[页], AND）       // ② 只在 p.sel 声明且该 ds 有该字段时
 → view.filter(r)                           // ③ 视图级硬过滤（记账的「按月」挂这里）
 → applyViewFilter(rows,view)               // ④ 工具栏 vfilter（纯 AND）
 → ui.search 关键词（recTitle 匹配）         // ⑤
 → 排序：vcfg.sortBy > view.sortFn > DATE_F 默认
```

**记账能否直接吃**：能。`view.filter` 是**无参闭包**（签名 `function(r)`），语法足够表达「本月」：`filter:function(r){return String(r.date||'').slice(0,7)===billMonthCur()}`。**不需要**给 `rowsOf` 加任何东西。

**`viewBodyHTML(p,v)` 分派链**：见 0.1。

**「按日期分组 + 每组小计」没有任何现有渲染器能做**：

| 候选 | 能否复用 | 判定 |
|---|---|---|
| `groupHTML` | 按**外键**分桶（`buildBuckets(rows,fk,ds)` ~1189），且桶头只输出 `label · N`，无小计位；`flat` 分支（~3731）更是直接不分桶 | ❌ 加模式等于在"外键分组"函数里塞"按日期分桶+求和"的第二套语义，`buildBuckets` 的三种模式（单值/多值/空值）全用不上 |
| `tblHTML` | 支持 `vcfg.groupBy` 的表内分组头行（~4670），但表头是列，**没有"组头右侧两个数字"的位置**，且小计要额外一行 | ❌ |
| `timelineHTML` | `timeField` 升序 + 左列日期，语义是"一条按日期排的线" | ❌ 无小计、且升序 |
| **新增 `type:'billflow'` 专用渲染器** | 完全独立，不动任何既有渲染器 | ✅ **采用** |

**理由**：① 记账页头（翻月 + 月合计）本身就需要一个"页内子页头"，任何既有渲染器都没有这个位置；② 组头小计是**求和**，不是计数，需要 `dayTotals()` 这个新口径，塞进 `groupHTML` 会让"分组列表"这个全站共用件依赖记账数据；③ 新渲染器只被 1 个视图使用，回归面 = 0。

**注：`billflow` 是 `view.type`，绝不能做成第 6 种「形态」**。data.js ~3071 有硬断言 `want.length===6`（`VMODES` 与 `MODE_OPTS` 一一对应且各 6 项），加第 6 种形态会直接打红；且 PRD 的流水视图是**默认视图**，形态下拉的语义是"用户临时换一种看同样的数据"，与"这是模块主界面"是两件事。

### C. v72 形态 / 筛选体系接入（最容易踩的地方）

| 常量 / 函数 | 行 | 记账的处理 |
|---|---|---|
| `VMODES`(6) / `MODE_OPTS`(6) | 4164 / 4165 | **不改** |
| `vmodeAllowed(view)` | 4196 | 有 `ds`+`key` 且非 `focus` → 4 个新视图**默认全部放行**（流水/账户/账本有 ds） |
| `boardFieldOf(view)` / `boardOptsOK` | 4213 / 4208 | 只认「单值 select 且有 options」。`entry.dir/accountId/categoryId/ledgerId` 都是单值 select ✅ → 看板按任一维度可分列 |
| `calFieldOfOk(view)` | 4226 | `DATE_F.entry` 已登记 → 流水视图日历可用 ✅；account/ledger/billcat 无 DATE_F → 日历自动置灰（`modeWhy` 会给原因）✅ |
| `canMode` / `modeHTML` | 4244 / 4284 | **零改动** |
| `modeView` | 4266 | 流水视图切成「列表」时走 `groupHTML`（无 `groupBy` → flat 扁平列表）—— 这是**免费获得**的降级形态，可接受 |
| `vfilterAllowed` | 3935 | 放行 ✅ |
| `vfilterDimsOf` | 4018 | 通用三维 `status/priority/kind` 在 entry 上都不存在 → 不出现；`account` 有 `kind` → 自动出现「类型」✅；`DATE_F[ds]` 分支 → **【已裁决】加 `ds!=='entry'` 排除**，见 7.5 |
| `VFILTER_EXTRA`（一行写完） | 4009 | 追加 `entry:['dir','accountId','categoryId'],billcat:['dir']` |
| ⚠️ `vfilterDimsOf` 只认**单值 select** | 4018–4058 | entry 的 `dir`/`accountId`/`categoryId`/`ledgerId` 全是单值 select ✅；`amount`(money)、`note`(textarea)、`date` 不进筛选 ✅ |
| ⚠️ `pageSelKeys()` 去重 | 3948 | 记账页**不声明 `p.sel`** → 不会有页级下拉与视图筛选条打架 |

**为什么 `ledgerId` 刻意不登记进 `VFILTER_EXTRA`**：账本切换是**页级**语义（PRD B-13 的弹层，跨 4 个视图共享）。若同时进视图筛选条，就会出现「弹层选了账本 A、筛选条选了账本 B → 列表空，且用户看不出谁生效」—— 这正是 `pageSelKeys()` ~3948 那段注释明令禁止的"同一字段两个控件、两个状态各自为政"。

### D. 中文化与图标

- `LABELERS`（~2332–2364）+ `labelOf(ds,key,val)`（~2365）：**值≠显示名时必须登记**，否则表格/只读显示原始英文值（v72 的 `topic.color` 就是被记为已知限制的那例）。
  - `entry.dir` → **必须登记**（存 `out`/`in`/`move`，显示「支出/收入/转账」）。
  - `account.kind` / `entry.src` / `billcat.dir`：值本身用中文（「储蓄卡」「手动」「支出」）则直传即可，**不登记也不出问题**；但为一致性，`billcat.dir` 与 `entry.dir` 共用同一个 `BILL_DIRS` 词表 → 两处都必须登记。
- `ICONS`（代码里叫 **`IC`**，~1026–1063，另有 ~6889 追加 `IC.list`）= **32 个图标名**（唯一可用集，禁止自造图片）：
  `home check pen code brief dumb food game gear search plus close chev chevd filter sort star down menu panel page db trash ext clock timer sun moon tag chart chat list`
  `ic(n,cls)` ~1064；`pickIcon(f)` ~6400 按字段类型选图标。
  **记账选型**：页 `brief`（钱夹形状；与「角色结局」重名可接受——`star` 已被 3 页共用）· 账本 `page` · 账户 `db` · 分类 `tag` · 各类分类图标从 `IC` 里挑最贴近的（餐饮→`food`、交通→`chev`、购物→`tag`、娱乐→`game`、学习→`page`、通讯→`chat`、数码→`code`、居住→`home`、医疗→`plus`、人情→`star`、水电→`gear`、宠物→`dumb`、旅行→`sun`、其他→`filter`；工资→`brief`、奖金→`star`、兼职→`clock`、理财→`chart`、红包→`ext`、其他收入→`filter`）。
  ⚠️ `icon` 字段是**自由文本**（沿用 `habit.icon` ~2002 的写法 `{key:'icon',label:'图标',placeholder:'如 dumb / food'}`），不做枚举校验 —— 但种子只写上面这 32 个名字里的值。

### E. 移动端写白名单（~7922–7938）

```
var MOBILE_WRITE={action:'*',habitlog:'*',note:'*',qa:'*',
  collection:['status','progress','rating'],task:['status','completedAt']};
var MOBILE_CREATE={action:1,habitlog:1,note:1,qa:1};
function mobileViewOn(){return window.innerWidth<=820}
function fieldWritable(ds,key){ m=MOBILE_WRITE[ds]; if(m==null)return false; if(m==='*')return true; ... }
function recordCreatable(ds){return !mobileViewOn()||!!MOBILE_CREATE[ds]}
function mobileReadonlyBanner(ds){ if(!mobileViewOn()||MOBILE_WRITE[ds]!=null)return ''; ... }
```

判定逻辑：`MOBILE_WRITE[ds]==null` 是"整个 ds 只读"的**唯一判据**（连只读横幅也由它决定）。所以：

| 数据集 | 改动 |
|---|---|
| `entry` | `MOBILE_WRITE.entry='*'` + `MOBILE_CREATE.entry=1` → 全字段可写、可新建、可删（`delRec` ~6860 与 `groupHTML`/`tblHTML` 的删除钮都走 `recordCreatable`，自动生效） |
| `account` / `billcat` / `ledger` | **两个表都不加** → 自动落到"只读 + 横幅" ✅ 零代码 |

**额外一处必须改**：`delRec(ds,id)` ~6859–6869 目前**无条件 `confirm()`**。PRD 5.4「窄屏弹确认、宽屏不弹」要求对 `entry` 宽屏跳过确认。改法（只对 entry 生效，不碰既有 ds 行为）：

```
if(ds!=='entry'||mobileViewOn()){ if(!confirm('确定删除这条「'+SCHEMA[ds].label+'」吗？'))return false; }
```

### F. 侧栏与页面

- `PAGES`（~2451–2740）：扁平数组，每项 `{id,label,icon,group,eyebrow,desc,views:[...]}`。
- `GROUPS`（~6351）= `['成长','角色','内容','系统']`；`renderSide()` ~6370 走 `GROUPS.forEach(g)` 内再 `PAGES.filter(function(p){return p.group===g})`，**`group:''` 的 home 单独前置**。
- 新增「生活」分组要改 **2 处**：`GROUPS` 追加 `'生活'`；新页 `group:'生活'`。
  `GROUPS` 是**单行数组字面量**且被 data.js ~380 **逐字**锚定（`gLine===...`）→ 必须同步改断言。
- **最终侧栏顺序**（先 home，再按 GROUPS 顺序，组内按 PAGES 顺序）：
  `仪表盘 / 成长(行动 打卡 番茄钟 任务 习惯 作息 关卡 复盘 校准区 倒数纪念日) / 角色(角色素质 角色成就 角色结局) / 内容(图书馆 知识库 AI问答 主题库 内容创作) / 系统(数据与设置) / 生活(记账)`
  → 「生活」在**最末**：不移动任何既有页任何位置（PRD B-12 判据② 直接满足），且与 PRD 5.1 括注的分组列举一致。
- **页数 20 → 21；视图数 51 → 55**（+4：`flow` / `accounts` / `stats` / `books`）。
  会打红的断言见「九」。N = **55**。

---

## 一、设计总览（新增/修改点）

| # | 区域 | 文件位置（函数 / 常量） | 改动性质 | 影响面 |
|---|---|---|---|---|
| 1 | 结构表 | `STRUCT.groups.billing`（~949 后） | 新增一行分组 + 4 键 | emptyData/seed/normalize/clearSample/概览/同步计数 全自动派生 |
| 2 | 字段定义 | `SCHEMA`（~2142 前追加 4 条） | 纯新增 | 编辑器/表格/详情/搜索/导出 全自动 |
| 3 | 新字段类型 | `money` 接线 7 处（见三） | 纯新增分支 | 只有显式声明 `type:'money'` 的字段生效，既有字段零影响 |
| 4 | 标题 / 日期 | `TITLE`（~2374 前）+ `TITLEFN`（~2380 前）+ `DATE_F`（~2756 前） | 纯新增键 | 详情标题、日历、排序 |
| 5 | 云同步 | `SYNC_TYPES` + `SYNC_DSMAP`（~7398 / ~7413 前） | 纯新增 4+4 键 | 漏登 = 静默不同步 |
| 6 | 种子 | `seed()`（~1444 循环**之后**） | 新增段（含 `BILL_*_INIT` 常量） | 内建分类/账本/账户 不被「清空示例」清掉 |
| 7 | 概览 | `setOverHTML`（~5969 后） | 手写 4 项 | 唯一需要手改的概览点 |
| 8 | 中文显示 | `LABELERS`（~2363 前） | 纯新增 `entry`/`billcat` 键 | 表格/只读不显示英文原值 |
| 9 | 弹窗小节名 | `SECT2`（~2774 前） | 纯新增 4 键 | 记录编辑器第二节标题 |
| 10 | 派生区 | `ROLLUPS`（~2787 前） | 新增 `account` 分支 | 账户详情显示「当前余额」（派生，不写回） |
| 11 | 派生值口径 | 新增 `acctBalance`/`dayTotals`/`monthTotals`（放在 `ROLLUPS` 之后、`rowsOf` 之前） | 新增 3 函数 | 全站唯一口径 |
| 12 | 渲染器 | 新增 `billflowHTML` / `accountBalHTML` / `billstatHTML` / `booksHTML`（放 `countdownHTML` ~6302 之后） | 新增 4 函数 | 零既有改动 |
| 13 | 分派 | `viewBodyHTML`（~6333，`countdown` 分支之后、末条 `return tblHTML` 之前） | 插 4 条 if | **漏插 = 静默变表格** |
| 14 | 视图说明 | `viewDesc`（~5117 map 内） | 纯新增 4 键 | 卡片描述位 |
| 15 | 页面登记 | `PAGES`（~2740 `]` 前追加） | 新增 1 页 4 视图 | 21 页 55 视图 |
| 16 | 侧栏 | `GROUPS`（~6351） | 追加 `'生活'` | 只多一个组，既有 4 组位置不变 |
| 17 | 筛选维度 | `VFILTER_EXTRA`（~4009，**同一行**内追加） | 追加 2 个 ds | 流水/分类多出筛选下拉 |
| 17b | **截止态排除**〔裁决 1〕 | `vfilterDimsOf`（~4057 的 `if(DATE_F[ds])`） | 改成 `if(DATE_F[ds]&&ds!=='entry')` | 只影响 entry 一个 ds，其余 11 个登记了 DATE_F 的 ds 行为不变（见 7.5） |
| 18 | 手机白名单 | `MOBILE_WRITE` / `MOBILE_CREATE`（~7922 / 7924） | 各追加 `entry` | 手机可记账；账户/分类/账本仍只读 |
| 19 | 删除确认 | `delRec`（~6862） | 条件化 confirm（只对 entry 宽屏跳过） | 既有 ds 行为**不变** |
| 20 | 快速新增条 | `QUICKADD_SKIP`（~823） | 追加 `entry:1` | 防止流水页顶部出现"回车速建"产出无金额脏记录 |
| 21 | 弹层 | `renderModal`（~6668 前）+ 新增 `billNewHTML`/`billBookHTML` + `onClick` 分支 | 新增 2 弹层 + 1 提交函数 | 「记一笔」「选账本」 |
| 22 | 内存态 | `ui.bm=''`（~1073 `ui.setTab` 之后**另起一行**） | 新增 1 行 | 月游标（纯内存，与 `ui.vmode` 同口径） |
| 23 | 卡片头新建钮 | `mainCardAction`（~5131） | 加**单行**闸门 `if(v&&v.noNew)return '';` | 只对 `noNew` 视图生效，既有 20 视图行为不变（见 6.5） |
| 24 | **悬浮按钮**〔裁决 2〕 | `<style>` 末尾新增 3 条规则（`.bill-fab` / `:hover` / `.nt.detail-open .bill-fab{display:none}`） | 新增（项目第 5 处 `position:fixed`） | 新类名，零既有选择器改动（见 4.6.2） |
| 25 | FAB 渲染 | 新增 `billFabHTML()` + `bodyHTML`（~6346）插**一行** | 新增 1 函数 + 1 行 | 只在 `p.id==='billing'` 时输出；`bodyHTML` 的两条既有断言有余量（见 4.6.3） |
| 26 | **`dir` 不可改**〔裁决 3〕 | `onChange` 的 `data-pf` 分支（~7194） | 插 3 行写回拦截 | 只对 `billcat.dir` 且记录已存在时生效；覆盖编辑器全部路径，导入/云合并无防线（见 7.6） |
| 27 | 测试 | `_qa/data.js` / `port26.js` / `port27.js` + 新增 `mut33*.js` | 改锚点 + 加断言（23 条） | 见「九」 |

---

## 二、数据模型落地（逐处确切填法）

### 2.1 `STRUCT`

```
  // 【v73·记账】第 12 个分组。entries 放最后：它持 ledgerId/accountId/categoryId 三个外键，
  //   父表在前读日志更直观。分组顺序不影响侧栏（侧栏由 GROUPS 决定），只影响派生循环顺序。
  billing:['ledgers','accounts','categories','entries']
```

### 2.2 顶部常量（新增，放在 `PRIO_OPTS` 等词表区之后、`STRUCT` 之前）

```
// 【v73·记账】方向唯一词表：值存英文（稳定、可跨端），显示走 LABELERS.entry.dir。
var BILL_DIRS=[{value:'out',label:'支出'},{value:'in',label:'收入'},{value:'move',label:'转账'}];
// 账户类型：值即显示名（同 collection.status 口径），不走 LABELERS。
var BILL_ACCT_KINDS=['现金','储蓄卡','信用卡','电子钱包','投资账户'];
// 记录方式：值即显示名。
var BILL_SRC=['手动','周期','导入'];
// 内建支出分类 14 项（顺序 = 表单顺序）。
var BILL_CATS_OUT=[
  {name:'餐饮',icon:'food'},{name:'交通',icon:'chev'},{name:'购物',icon:'tag'},{name:'居住',icon:'home'},
  {name:'医疗',icon:'plus'},{name:'娱乐',icon:'game'},{name:'学习',icon:'page'},{name:'人情',icon:'star'},
  {name:'通讯',icon:'chat'},{name:'水电',icon:'gear'},{name:'宠物',icon:'dumb'},{name:'旅行',icon:'sun'},
  {name:'数码',icon:'code'},{name:'其他',icon:'filter'}];
// 内建收入分类 6 项。
var BILL_CATS_IN=[
  {name:'工资',icon:'brief'},{name:'奖金',icon:'star'},{name:'兼职',icon:'clock'},
  {name:'理财',icon:'chart'},{name:'红包',icon:'ext'},{name:'其他',icon:'filter'}];
```

### 2.3 `SCHEMA`（4 条，全部纯新增）

```
ledger:{label:'账本',list:function(){return data.billing.ledgers},fields:function(){return[
  {key:'name',label:'账本名',required:true,placeholder:'如 日常账本 / 部门账本'},
  // 图标取 IC 里已有的名字（与 habit.icon 同口径：自由文本 + placeholder 提示，不做枚举校验）
  {key:'icon',label:'图标',placeholder:'如 page / db / brief'},
  {key:'order',label:'排序',type:'number'}]}},
account:{label:'账户',list:function(){return data.billing.accounts},fields:function(){return[
  {key:'name',label:'账户名',required:true,placeholder:'如 交通银行储蓄卡'},
  // tail 只用于列表副行显示「(6307)」，不参与任何计算 → 纯文本，不做数字校验
  {key:'tail',label:'尾号',placeholder:'后 4 位，如 6307'},
  {key:'kind',label:'类型',type:'select',options:BILL_ACCT_KINDS},
  // opening 是**唯一存值的余额类字段**（PRD 4.2）；type:'money' → 整数分
  {key:'opening',label:'期初余额',type:'money',required:true},
  {key:'note',label:'备注',type:'textarea'}]}},
billcat:{label:'分类',list:function(){return data.billing.categories},fields:function(){return[
  {key:'name',label:'分类名',required:true,placeholder:'如 餐饮 / 工资'},
  // dir 创建后不可改（PRD 4.2）：UI 层目前不拦，靠"改了会翻转历史统计"这条验收判据约束；
  //   真正要做强约束需要只读字段机制，属另一轮决策（见「十·三」）。
  {key:'dir',label:'方向',type:'select',options:BILL_DIRS,required:true},
  {key:'icon',label:'图标',placeholder:'如 food / tag'},
  {key:'order',label:'排序',type:'number'},
  {key:'archived',label:'归档',type:'select',options:[{value:0,label:'正常'},{value:1,label:'已归档'}]},
  // seeded 由种子写入，不进表单（表单里不给用户改：它是"这是内建分类"的标记）
  {key:'seeded',label:'内建',type:'select',options:[{value:0,label:'否'},{value:1,label:'是'}]}]}},
entry:{label:'流水',list:function(){return data.billing.entries},fields:function(){return[
  {key:'date',label:'日期',type:'date',required:true,noDue:true},
  {key:'time',label:'时间',type:'time'},
  {key:'dir',label:'方向',type:'select',options:BILL_DIRS,required:true},
  // amount 恒 > 0（方向由 dir 表达）→ money 类型；0/空由「记一笔」弹层拦，不在字段层拦
  {key:'amount',label:'金额',type:'money',required:true},
  // 分类下拉**不按方向过滤**（SCHEMA 的 options 是无参函数，拿不到本记录的 dir）；
  //   按方向过滤在「记一笔」弹层里做（PRD B-06 判据② 指的是那个表单）。
  {key:'categoryId',label:'分类',type:'select',options:function(){return billCatOpts()}},
  {key:'accountId',label:'账户',type:'select',options:function(){return billAcctOpts()}},
  {key:'toAccountId',label:'转入账户',type:'select',options:function(){return billAcctOpts()}},
  {key:'ledgerId',label:'账本',type:'select',options:function(){return billLedgerOpts()}},
  {key:'note',label:'备注',type:'textarea'},
  {key:'src',label:'记录方式',type:'select',options:BILL_SRC}]}}
```

配套 3 个下拉/名称解析函数（放在 `qaOpts` ~2185 之后，与既有 `xxxOpts` 同区）：

```
function billLedgerName(id){var n='';data.billing.ledgers.forEach(function(x){if(x.id===id)n=x.name});return n}
function billAcctName(id){var n='';data.billing.accounts.forEach(function(x){if(x.id===id)n=x.name});return n}
function billCatName(id){var n='';data.billing.categories.forEach(function(x){if(x.id===id)n=x.name});return n}
function billLedgerOpts(){return data.billing.ledgers.map(function(x){return{value:x.id,label:x.name||'未命名'}})}
function billAcctOpts(){return data.billing.accounts.map(function(x){return{value:x.id,label:x.name||'未命名'}})}
function billCatOpts(){return data.billing.categories.map(function(x){return{value:x.id,label:x.name||'未命名'}})}
```

> **关于 `order` 字段的一个必要说明**（预判评审会问）：`action.order` 曾在 2026-10-11 被用户明确删除，理由是「手填数字排序是第二真相源：它与派生排序（dueDate/优先级）并存时，用户改一个、界面排另一个」。
> `ledger.order` / `billcat.order` **不违反**那条裁定，因为它们是**唯一的**排序依据（没有 dueDate / priority 之类的派生排序与之竞争），且**必须存**：
> B 型同步按 `id` 合并记录、不保证数组顺序跨设备一致 —— 若靠"数组插入顺序"决定账本/分类的展示顺序，两台设备看到的顺序会不同。
> 判定口径：**「有派生排序可选」的字段不存 order；「没有派生排序」的配置清单必须存 order。**

### 2.4 `TITLE` / `TITLEFN` / `DATE_F`

```
// TITLE 追加（~2374 前）
  ledger:'name',account:'name',billcat:'name'
// TITLEFN 追加（~2380 前）：流水没有标题字段，显示名由「分类名 + 金额」派生
  entry:function(r){
    var n=billCatName(r.categoryId)||(r.dir==='move'?'转账':(SCHEMA.entry?'流水':''));
    var a=fmtCents(r.amount);
    return (n||'流水')+(a?(' · '+a):'');
  }
// 注意：recTitle 的调用方会 esc()，这里只返回纯文本，绝不拼 HTML。

// DATE_F 追加（~2756 前）
  // 【v73·记账】date 是唯一参与日期计算的字段（同 daily/pomodoro 口径：记录类日期 → noDue）
  entry:'date'
```

### 2.5 云同步

```
// SYNC_TYPES 追加（~7398 前）
  // 【v73·记账】四个全部 B 型：流水会被改错、分类/账户/账本会被两侧维护；A 型并集会让"改金额"被静默忽略
  'billing/ledgers':'B','billing/accounts':'B','billing/categories':'B','billing/entries':'B'
// SYNC_DSMAP 追加（~7413 前，冲突副本取名用）
  'billing/ledgers':'ledger','billing/accounts':'account',
  'billing/categories':'billcat','billing/entries':'entry'
```

### 2.6 `emptyData` / `seed` / `clearSample`

**`emptyData`：零改动**（`STRUCT.groups` 循环自动产出 4 个空数组）。**P0 不新增 settings 键** —— 金额一律不带 ¥（这正是 PRD 7.2 决策 6 的默认值），默认账户/账本由"第一条"兜底（`billDefaultAcct()` / `billDefaultLedger()`）。P1 的记账设置再加 `billYen/billAcct/billLedger/billCat` 四键，并**同时**登记到 `SET_KEYS`（~7115，见「十·二」）。

**`seed`：在 ~1444 那个 `sample` 循环**之后**、`return s` 之前**追加：

```
  // 【v73·记账】⚠️ 必须写在上面的 sample 标记循环**之后**：
  //   内建分类 / 日常账本 / 初始账户是**功能的一部分，不是示例** —— 清空示例数据后模块必须立刻可用
  //   （没有任何账户 → entry.accountId 必填无从满足 → 模块变成不可用）。
  //   示例流水反过来必须**手写** sample:true，才能被「清空示例数据」清掉。
  var bl1=uid(),ba1=uid(),ba2=uid(),bc={},bci=0;
  s.billing.ledgers=[{id:bl1,name:'日常账本',icon:'page',order:1}];
  s.billing.accounts=[
    {id:ba1,name:'交通银行储蓄卡',tail:'6307',kind:'储蓄卡',opening:100000,note:''},
    {id:ba2,name:'微信钱包',tail:'',kind:'电子钱包',opening:0,note:''}];
  s.billing.categories=[];
  BILL_CATS_OUT.forEach(function(c){
    var id=uid();bc[c.name]=id;bci++;
    s.billing.categories.push({id:id,name:c.name,dir:'out',icon:c.icon,order:bci,archived:0,seeded:1});
  });
  BILL_CATS_IN.forEach(function(c){
    var id=uid();bc['in:'+c.name]=id;bci++;
    s.billing.categories.push({id:id,name:c.name,dir:'in',icon:c.icon,order:bci,archived:0,seeded:1});
  });
  s.billing.entries=[
    {id:uid(),date:t,time:'12:30',dir:'out',amount:1768,categoryId:bc['餐饮'],accountId:ba1,
     toAccountId:'',ledgerId:bl1,note:'午餐（示例）',src:'手动',sample:true},
    {id:uid(),date:t,time:'08:10',dir:'out',amount:450,categoryId:bc['交通'],accountId:ba2,
     toAccountId:'',ledgerId:bl1,note:'地铁（示例）',src:'手动',sample:true},
    {id:uid(),date:addDays(t,-1),time:'09:00',dir:'in',amount:1500000,categoryId:bc['in:工资'],accountId:ba1,
     toAccountId:'',ledgerId:bl1,note:'月薪（示例）',src:'手动',sample:true}];
```

> 金额字面量一律**整数分**：`100000` = 1000.00 元，`1768` = 17.68 元，`1500000` = 15000.00 元。种子里**不准出现小数点**（这是最容易写错的一处，见「十·一」）。

**`clearSample`：零改动**。语义已经足够：`!x.sample`。种子没打标记 → 保留；示例流水打了 → 清掉。**不加任何 billing 专属分支**。

### 2.7 `setOverHTML`（唯一手改的概览点）

在 ~5969 `['纪念日',...]` 之后插入：

```
    // 【v73·记账】新增数据集必须在概览里可见 —— 这是「全链路登记」的最后一环（PRD 7.3 #6）
    ['账本',data.billing.ledgers.length],['账户',data.billing.accounts.length],
    ['分类',data.billing.categories.length],['流水',data.billing.entries.length],
```

### 2.8 `SECT2` / `LABELERS` / `ROLLUPS`

```
// SECT2 追加（~2774 前）：记录编辑器第二节标题（全站统一「<名词>+信息」）
  ledger:'账本信息',account:'账户信息',billcat:'分类信息',entry:'流水信息'

// LABELERS 追加（~2363 前）
  ledger:{},
  account:{kind:function(v){return v==null?'':String(v)}},
  billcat:{dir:optLabel(BILL_DIRS)},
  // dir 存英文 out/in/move → **必须**登记，否则表格与只读显示原始英文值
  entry:{dir:optLabel(BILL_DIRS),categoryId:billCatName,accountId:billAcctName,
         toAccountId:billAcctName,ledgerId:billLedgerName,
         src:function(v){return v==null?'':String(v)}}

// ROLLUPS 追加（~2787 前）：账户详情的派生区只显示余额（**派生，绝不写回**）
  account:function(r){return [['当前余额',fmtCents(acctBalance(r.id))],
    ['流水笔数',rollupCount('entry','accountId',r.id)]]}
```

---

## 三、新增字段类型 `money` 的接线（含解析算法）

### 3.1 契约

| 项 | 规定 |
|---|---|
| 存储 | **整数分**（`1768` = 17.68 元）。永远不是浮点、不是字符串 |
| 空值 | `''`（空串）。**0 是合法值**（`0` 分），空与 0 严格区分 |
| 负值 | 合法（仅 `account.opening` 需要；`entry.amount` 恒 > 0） |
| 显示 | 两位小数 + 千分位；是否带 `¥` 由设置决定（**P0 恒不带**，即 PRD 决策 6 的默认值） |
| 精度上限 | 整数部分 ≤ 9 位（最大 999,999,999.99 元 ≈ 1e11 分，远小于 2^53，安全） |

### 3.2 解析算法（**不出现任何浮点乘法**）

> ⚠️ **本条曾是错误立论，已更正（2026-11-04）**。原稿写的是
> 「`Math.round(yuan*100)` 会得到 1767 分，因为 `Number('17.68')*100 === 1767.9999999999998`」——
> **这条是错的**，工程师实测抓出来的。实测：
> ```
> 17.68*100              → 1768          Math.round(17.68*100)  → 1768
> Number('17.68')*100    → 1768          （乘积本身就舍入到 1768，不存在 1767.9999999999998）
> 20 万个随机样本（整数位 ≤9 位 + 两位小数）→ Math.round 出错 0 个
> ```
> 在「整数位 1~9 位 + 最多两位小数」这个输入域内，两位小数 ×100 的相对误差约 1e-14，远小于 0.5，
> **`Math.round` 必然给出正确整数** → 这是个**等价变异体，用它当反例杀不死任何变异**。
> 原稿留着会让人反向误解（以为可以放心用 / 或以为 Math.round 真错），故按"写了就写清"的惯例保留痕迹。

**那真正的失败模式是什么？—— 不是"四舍五入"，是"截断"与"不取整"**（实测）：

| 写法 | `'0.29'`（应为 29 分） | 结论 |
|---|---|---|
| `Math.round(Number(s)*100)` | `Math.round(28.999999999999996)` → **29** ✅ | 在本输入域内**正确** |
| `Math.floor(Number(s)*100)` / `parseInt(...)` | `28` ❌ | **0~200 元区间就有 1145 个错误样本**；`'1.15'` 同理 → 114 而不是 115 |
| 直接存 `Number(s)*100` 不取整 | `28.999999999999996`（非整数） | JSON 里出现长小数，且"恒为整数"的契约被破 |

所以「不要用浮点乘」这条**结论仍成立**，但理由要换成下面三条（不是"Math.round 会错"）：

1. **负数与 `-0.5` 这类边界不依赖浮点符号处理**：`'-0.05'` 走 `Number('0.05')*100` 再取负，符号与取整顺序（先取整还是先取负）会互相影响；字符串切分把"符号"与"数值"彻底分开，`-0.05 → -5` 一步到位。
2. **格式判定本来就必须在字符串层做**：`'17.'`（补零成 `.00`）、`'.5'`（拒）、`'1.005'`（拒）、`'12..5'`（拒）都是**字符串可见性**问题，`Number()` 之后信息就丢了。既然已经切过一遍字符串，就在同一层把数值也算完，不引入第二套解析（这正是 PRD 7.1 第一条风险「换算出现第二套口径」）。
3. **放宽输入域时整数运算仍然精确**：将来若要支持三位小数四舍五入、科学计数法、或超 9 位整数，字符串切分只需改正则与补零位数；而那时 `Math.round(x*100)` 才**真的**会出错（例如三位小数 `'1.005'` → `100.49999999999999` → round → **100**，正确应是 101）。这是"为将来的放宽留出正确性"，不是"现在 Math.round 就错"。

```
// 用户输入（元，字符串）→ 整数分。返回 '' 表示空；返回 null 表示非法（调用方拒绝写入并提示）。
// 实现选字符串切分的**理由见上方三条**（不是"Math.round 会算错"——在本输入域内它是对的）。
//    本实现把**整数部分与两位小数分别取成字符串，再各转整数相加**，全程只做整数运算。
function parseCents(raw){
  var s=String(raw==null?'':raw).replace(/^\s+|\s+$/g,'');
  if(!s)return '';
  s=s.replace(/^[¥￥]\s*/,'');            // 容许误输入货币符号
  s=s.replace(/,/g,'');                   // 容许千分位
  // 只认「可选负号 + 1~9 位整数 + 可选 . + 0~2 位小数」
  //   1.005 → 3 位小数 → 拒；1e3 → 含 e → 拒；12..5 → 两个点 → 拒；'.5' → 拒（要求整数部分）
  if(!/^-?\d{1,9}(\.\d{0,2})?$/.test(s))return null;
  var neg=s.charAt(0)==='-';
  if(neg)s=s.slice(1);
  var dot=s.indexOf('.');
  var ip=dot<0?s:s.slice(0,dot);
  var fp=dot<0?'':s.slice(dot+1);
  while(fp.length<2)fp+='0';              // '17.6'→'60'；'17.'→'00'；'17'→'00'
  var cents=Number(ip)*100+Number(fp);    // 整数 × 整数 + 整数 → 精确
  return neg?-cents:cents;
}
```

**逐项对照 PRD B-04 判据④**：

| 输入 | 结果 | 说明 |
|---|---|---|
| `17.68` | `1768` | `17*100+68` |
| `17.6` | `1760` | 补零成 `.60` |
| `17.` | `1700` | `\d{0,2}` 允许尾点 |
| `0.10` | `10` | |
| `1.005` | `null` | 3 位小数 → 拒绝（不规整：规整会静默改用户输入） |
| `1e3` | `null` | 含 `e` → 拒绝 |
| `12..5` | `null` | 两个点 → 拒绝 |
| `.5` | `null` | 无整数部分 → 拒绝 |
| `-17.68` | `-1768` | |
| `¥17.68` / `1,768.00` | `1768` | 容错 |
| `''` / 全空白 | `''` | 空 ≠ 0 |
| `0` | `0` | 合法；`entry` 由弹层拦（`amount<=0` 保存钮禁用） |

### 3.3 显示算法

```
// 整数分 → 显示串。opt.yen 为真时带 ¥（P0 恒不带）。
function fmtCents(c,opt){
  if(c===''||c==null)return '';
  var n=Number(c);
  if(!isFinite(n))return '';
  var neg=n<0;
  if(neg)n=-n;
  n=Math.round(n);                          // 兜底：脏数据里的非整数先取整（幂等）
  var ip=Math.floor(n/100),fp=n%100;        // 整数除法/取模：对整数精确
  var ips=String(ip).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return (neg?'-':'')+((opt&&opt.yen)?'¥':'')+ips+'.'+(fp<10?'0':'')+fp;
}
```

`fmtCents(1768)==='17.68'` · `fmtCents(100)==='1.00'` · `fmtCents(0)==='0.00'` · `fmtCents(-1768)==='-17.68'` · `fmtCents(123456789)==='1,234,567.89'`

> ⚠️ **命名冲突**：文件里已有 `function money(n){return '¥'+Number(n||0).toLocaleString('zh-CN')}`（~1014，实测全库**零调用**的死函数）。它作用在**元**且无小数位，**绝不可复用**。新函数一律叫 `fmtCents` / `parseCents`，不要叫 `money` / `num`。

### 3.4 七处接线（改法逐处）

| # | 位置 | 行 | 改法 |
|---|---|---|---|
| 1 | `panelInput` 编辑器 | ~6509 之前 | `if(f.type==='money'){return '<input class="npin" type="text" inputmode="decimal" value="'+esc(fmtCents(v))+'"'+a+' placeholder="'+esc(f.placeholder||'0.00')+'">';}` <br>**用 `type="text"` 不用 `number`**：`number` 会接受 `1e3`（且 `.value` 对非法输入返回 `''`，等于静默清空用户输入）。拦截交给 `parseCents`。 |
| 2 | `cellHTML` 表格 | ~4611 之前 | `if(f.type==='money')return (v===''||v==null)?'<span class="muted">—</span>':esc(fmtCents(v));` |
| 3 | `roFieldHTML` 手机只读 | ~7947 后 | `} else if(f.type==='money'){ txt=fmtCents(v);` （走进最后的 `esc(txt||'—')`） |
| 4 | 写回（`onChange`） | ~7199 | `rec[k]=billFieldVal(f,el);` |
| 5 | 写回（`onInput`） | ~7255 | `rec[k]=billFieldVal(f,el);` |
| 6 | 写回统一出口（新增） | 紧邻 `roFieldHTML` 之上 | 见下 |
| 7 | `pickIcon` | ~6406 后 | `if(f.type==='money')return 'chart';` |

```
// money 字段的**唯一写回出口**（onChange / onInput 两处共用）。
// 返回 null 表示非法输入：调用方**不写入**、toast 提示、并把控件标红后还原 —— 绝不把 null 存进数据。
function billFieldVal(f,el){
  if(f&&f.type==='money'){
    var c=parseCents(el.value);
    if(c===null){toast('金额只能填数字，最多两位小数');el.value=fmtCents(el.getAttribute('data-last')||'');return null}
    el.setAttribute('data-last',String(c));
    return c;
  }
  return (f&&f.type==='number')?(el.value===''?'':Number(el.value)):el.value;
}
```

> 调用方（7199 / 7255）需要一行保护：`var nv=billFieldVal(f,el); if(nv===null)return; rec[k]=nv;`

### 3.5 归一化（`normalize` 里的一处，**刻意不猜测单位**）

```
// 【v73·记账】money 字段只做"必须是非负/负整数字面量"的整形，**绝不**做「浮点元 → 分」的猜测式迁移。
//   理由：记账是本轮新增数据集，不存在历史数据；一旦写 Math.round(v*100)，
//   老数据里的 1768（分）会被变成 176800（分）—— 静默放大 100 倍，且只有核对时才发现。
function normMoneyFields(ds,list){
  var ok={};
  dsFields(ds).forEach(function(f){if(f.type==='money')ok[f.key]=true});
  if(!Object.keys(ok).length)return;
  list.forEach(function(r){
    if(!r||typeof r!=='object')return;
    Object.keys(ok).forEach(function(k){
      var v=r[k];
      if(v===''||v==null)return;                    // 空保持空（不补 0）
      var n=Number(v);
      if(!isFinite(n)){r[k]='';return}              // 脏值清零而不是存 NaN
      r[k]=Math.round(n);                           // 只取整，不乘 100
    });
  });
}
```
调用点：`normalize` ~1466 `normSelectFields(kk,d[g][kk]);` 之后加一行 `normMoneyFields(kk,d[g][kk]);`。
`sortableKeys` ~1180 追加 `||f.type==='money'`；`cmpBy` ~1242 的 kind 映射改为
`f.type==='date'?'date':((f.type==='number'||f.type==='money')?'num':'text')`。

---

## 四、`billflow` 渲染器设计

### 4.1 函数签名与数据契约

```
// 记账主视图（type:'billflow'）。吃 rowsOf(view) 的**扁平已筛已排数组**，不再自己取数。
//   契约：rows 里每条都是 live 的 entry（墓碑已被 liveList 剔除）；
//        金额字段 amount 是整数分；dir ∈ {out,in,move}。
//   为什么吃 rowsOf 而不是 data.billing.entries：
//     「共 N 条」、周筛选、形态切换、日历明细全部走 rowsOf（口径唯一），
//     自取数会让筛选条变成假控件（v72 已经踩过：qualityHTML 曾直接读 data）。
function billflowHTML(view){
  var rows=rowsOf(view).slice();          // 已按 rowsOf 的默认排序（DATE_F）排过，这里再按「日期+时间」稳定重排
  ...
}
```

### 4.2 排序（**降序**，与 PRD「按日期倒序」一致）

```
  rows.sort(function(a,b){
    var x=String(a.date||''),y=String(b.date||'');
    if(x!==y)return x<y?1:(x>y?-1:0);          // 日期降序
    var ta=String(a.time||'00:00'),tb=String(b.time||'00:00');
    return ta<tb?1:(ta>tb?-1:0);               // 同日内时间降序（无 time → 视为 00:00，排当天最后）
  });
```
> 注意与 `rowsOf` 默认排序的**关系**：默认是 `DATE_F` 升序（`cmpBy`）。本函数自己降序重排一次，**不改 `rowsOf`**（否则会动到日历/看板/表格的既有口径）。这是"渲染器内部再排"的唯一一处例外，注释里必须写明原因。

### 4.3 分组与小计

分组与求和全部交给派生函数（见「五」），渲染器**只负责输出 DOM**：

```
  var mt=monthTotals(rows);                    // {in:…, out:…}（排除 move）
  var days=dayTotals(rows);                    // [{date:'YYYY-MM-DD',in:…,out:…}]，日降序
```

`dayTotals` 内部按 `date` 分桶求和，`out` 累加 `dir==='out'` 的 `amount`，`in` 累加 `dir==='in'`，**`move` 一律跳过**（PRD B-08 判据①：转账不进支出合计）。转账在行上照常显示（金额前不加 `+`/`-`，用中性色 + 转入账户名）。

### 4.4 DOM 结构（**本节零新增 CSS**，全部复用既有类；悬浮按钮另见 4.6）

```
billHeadHTML(view,mt)                         // 视图内子页头
  <div class="gline" style="display:flex;align-items:center">
    <button class="nt-tb" data-act="bmprev">‹</button>
    <span class="gt blue">2026年11月</span>
    <button class="nt-tb" data-act="bmnext">›</button>
    <span class="sp"></span>
    <span class="gt red">支 1,234.56</span>
    <span class="gt">收 15,000.00</span>
  </div>
  // ⚠️ 【已裁决】页头**不放**「＋ 记一笔」按钮：录入入口统一由悬浮 FAB 承担（见 4.6），
  //   避免同页出现两个粒度相同的入口。

每个日期组：
  <div class="gline" style="display:flex;align-items:center">
    <span class="gt">11月3日 · 周一</span><span class="sp"></span>
    <span class="gt red">支 17.68</span><span class="gt">收 0.00</span>
  </div>
  <div class="nt-list">
    <div class="nt-li" data-open="1" data-ds="entry" data-id="{id}">
      <span class="t">{分类名或「转账 → 微信钱包」}</span>
      <span class="sp"></span>
      <span style="color:var(--red)">-17.68</span>     // out：var(--red)；in：var(--green)；move：中性 + 「→」目标账户
      <button class="nt-tb" data-act="del" data-ds="entry" data-id="{id}" style="color:var(--tx3)">[trash]</button>
    </div>
  </div>
```

- 用到的既有类：`.gline` `.gt` `.gt.red` `.gt.blue` `.sp` `.nt-list` `.nt-li` `.t` `.nt-tb` `.empty` `.muted`。
  右对齐靠 `.gline` 上的**行内 `style="display:flex"`**（`.gline` 本身不是 flex，`margin:12px 0 4px` 保留）。
- 行点击走 `data-open="1" data-ds="entry"` → **直接复用既有事件分派**，账单详情 = 既有记录编辑器（宽屏右侧面板 / 窄屏弹窗）。**不新写详情弹层**（PRD 6.1 明确要求复用这条路径）。
- 删除钮只在 `recordCreatable('entry')` 为真时渲染（复用既有判据）。

### 4.5 空态

```
  if(!rows.length)return billHeadHTML(view,{in:0,out:0})
    +'<div class="empty">'+emptyText(view,'本月还没有流水，点右下角「＋」记第一笔。')+'</div>';
```
`emptyText(view,fallback)` ~4139 会自动处理「有筛选生效」时换文案的情况，**必须经过它**，不许自拼空态。

### 4.6 悬浮按钮（FAB）—— 【已裁决：做真 FAB】

#### 4.6.1 环境核实结论（这决定了 z-index 与遮挡面）

实测全库 `position:fixed` **只有 4 处**（`grep position:fixed` 逐条核对）：

| 元素 | z-index | 行 | 与 FAB 的关系 |
|---|---|---|---|
| `.nt-side`（左侧抽屉） | 60 | ~492 | FAB 55 → **被抽屉压住**（抽屉展开时 FAB 不应可点）✅ 符合预期 |
| `.modal-backdrop`（弹层遮罩） | 80 | ~383 | 遮罩覆盖 FAB ✅（打开弹层时 FAB 不可点） |
| `.exit-screen` | 90 | ~416 | 同上 ✅ |
| `.toast` | 100 | ~423 | toast 盖在最上 ✅（提示不会被 FAB 挡） |

**并且确认没有底部导航**（全库无 `bottom nav` 类元素）→ 不需为底部导航留安全区。
**并且确认所有祖先容器都没有 `transform`**（`transform` 只出现在 `.toast` / `.nt-side`，均非 `#ntPage` 的祖先）→ 在页面内部声明的 `position:fixed` 会正确地相对**视口**定位，不会被 `overflow:hidden` 的 `.nt` 容器困住。

> ⚠️ **但有一处遮挡是你我都没预见到的**：`.nt.detail-open`（~521）把 `.nt` 变成
> `grid-template-columns:252px minmax(0,1fr) 400px` —— 宽屏打开右侧详情面板时，**右边 400px 是编辑面板**。
> FAB 固定在 `right:20px` 会**浮在详情面板的表单内容上**（z=55 > 面板的无 z-index）。
> **必须补一条 CSS 让它在面板打开时隐藏**（不是移动位置——移动会让按钮跳动）：
> ```
> .nt.detail-open .bill-fab{display:none}
> ```
> 这条规则只在 >1080px 生效（`@media(max-width:1080px)` ~534 已经把 `detail-open` 塌成单列且隐藏面板，窄屏本来就走弹窗，不冲突）。

#### 4.6.2 CSS（唯一新增样式块，6 条声明）

```
/* 【v73·记账】悬浮「记一笔」。z-index 55：低于 .nt-side(60) / .modal-backdrop(80) / .toast(100)，
   高于普通内容 → 侧栏展开、弹层打开、toast 提示三种情形都不会被它压住。 */
.bill-fab{position:fixed;right:20px;bottom:20px;
  bottom:calc(20px + env(safe-area-inset-bottom));
  z-index:55;display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-width:56px;min-height:56px;padding:0 18px;border:0;border-radius:28px;
  background:var(--blue);color:var(--bg);font-size:15px;font-weight:500;cursor:pointer;
  box-shadow:0 6px 18px rgba(0,0,0,.28)}
.bill-fab:hover{filter:brightness(1.08)}
/* 宽屏打开右侧详情面板时让位（面板占右侧 400px，FAB 会浮在表单上） */
.nt.detail-open .bill-fab{display:none}
```

三个必须照抄的细节：
1. **`bottom` 写两遍**（`20px` 在前、`calc(20px + env(...))` 在后）。浏览器若不认识 `env()`，第二条声明**整条失效**、回落到第一条 —— 若只写 `calc(20px+env(...))`，在不支持 `env()` 的环境里 `bottom` 会变成 `auto`，按钮直接跑到视口顶部。
2. 触控区 **56×56 ≥ 44px**（PRD B-11 单手可达 / G1）。
3. 配色用 `var(--blue)` / `var(--bg)` —— **与既有主按钮 `.nt-new`（~199 `background:var(--blue)`）逐字同源**，不新造颜色变量。hover 用 `filter:brightness(1.08)` 而不是抄 `.nt-new:hover` 的硬编码 `#1a72c9`：后者是为深色主题调的固定值，浅色主题下会偏暗。

#### 4.6.3 渲染位置与「只有一个入口」

```
// 记一笔 FAB：只在记账页出现（page 级，不是 view 级 —— 4 个视图都应该能记一笔）。
function billFabHTML(){
  if(!recordCreatable('entry'))return '';   // 手机端也只因 recordCreatable 为真而出（entry 在白名单里）
  return '<button class="bill-fab" data-act="billnew" title="记一笔">'+ic('plus')+' 记一笔</button>';
}
```

挂在 `bodyHTML(p,v)` 里（**一行**，紧跟 home 分支之后）：

```
function bodyHTML(p,v){
  var h='';
  if(p.id==='home')h+=commandStripHTML();
  if(p.id==='billing')h+=billFabHTML();      // 【v73】记账页悬浮「记一笔」
  ...
```

⚠️ 这一行有两处既有断言要照顾（实测距离：`bodyHTML` 的 `{` 到 `return h+pageGridHTML(...)` 当前仅 **195 字符**，上限 600）：
- `data.js:1349` `mustNot` — `bodyHTML` 前 120 字符内不得出现 `overviewStripHTML(p)`；本行不含该串 ✅
- `data.js:1380` `must` — `[\s\S]{0,600}return h+pageGridHTML(main,asideHTML(p,v)`；新增约 45 字符 → 约 240，余量充足 ✅

**为什么挂在 `bodyHTML` 而不是 `billflowHTML`**：挂在渲染器里 FAB 只在「流水」视图存在，切到账户/统计/账本就没有录入入口（而 PRD 5.1 的四个入口里，用户在统计页想补一笔是很自然的动作）。挂 page 级只多一行、且 `p.id==='billing'` 之外零影响。

**页面上最终有几个新建入口**（已按「不同粒度」对齐 PRD 的判断口径）：

| 入口 | 粒度 | 说明 |
|---|---|---|
| 页头「快速新增」（`pageActionBtn`） | 跨数据集（14 类） | 全站机制，每页都有，无法按页屏蔽；弹出的类型面板里**没有「流水」**（`QUICK_OPTS` ~6594 未登记 entry），不会误导 |
| 悬浮「记一笔」（FAB） | 单一数据集 · 快录 | 唯一的流水录入入口，金额第一焦点 |
| 卡片头「新建流水」 | — | **已由 `noNew:true` 抑制**（见 6.5） |


### 4.7 与五形态的关系

| 问题 | 结论 |
|---|---|
| `NATIVE_MODE['billflow']` 应该是 `'list'` 还是 `'table'` | **这个表不存在**（见 0.1）。等价的真实问题是「用户在形态下拉里切走之后回不回得来」：切到任何形态都不会改写 `view.type`（`modeView` 是浅拷贝，~4266），「默认」= `vmodeOf` 落 `'auto'` → 回到 `billflowHTML`。✅ |
| 流水视图切「列表」会怎样 | `modeHTML` → `groupHTML(modeView(view,'list'))`，该副本无 `groupBy` → 走 `flat` 分支（~3731）→ 扁平单列，行内 meta 由 `listRowMetaHTML` 输出（entry 没有 status/priority/kind/dueDate → 只有空 meta）。**可用但不含小计**，属用户主动降级，可接受 |
| 流水视图切「表格」会怎样 | `tblHTML`，`view.cols` 未声明 → `defaultCols(entry)`（~4229）= `['date','dir','amount','categoryId']` → 表格天然带金额列（money 已在 `cellHTML` 接线）✅ |
| 切「看板」 | 可用（`dir`/`categoryId`/`accountId` 都是单值 select） |
| 切「日历」 | 可用（`DATE_F.entry='date'`） |
| 切「画廊」 | 可用（无硬前置） |

---

## 五、派生值唯一口径（「绝不写回」的技术保障）

### 5.1 三个函数（放在 `ROLLUPS` 与 `rowsOf` 之间，即 ~2790 附近）

```
// ① 账户当前余额 —— **全站唯一**出现这条公式的地方。
//   opening + Σin(accountId) − Σout(accountId) + Σmove(toAccountId) − Σmove(accountId)
//   ⚠️ 刻意**不接 rows**：余额必须跨全部账本、跨全部月份（PRD B-05 判据⑤），
//      跟着列表筛选走会让"切账本看同一张卡余额不同"这个认知错误立刻出现。
function acctBalance(accountId){ ... }   // → 整数分

// ② 按日汇总 —— **纯函数，吃 rows**（= rowsOf 的结果，跟随筛选）
//   → [{date:'YYYY-MM-DD',in:整数分,out:整数分}]，date 降序；move 一律不计
function dayTotals(rows){ ... }

// ③ 月度汇总 —— 纯函数，吃 rows → {in:整数分,out:整数分}；move 不计
function monthTotals(rows){ ... }
```

**为什么 `acctBalance` 不接 rows 而 `dayTotals/monthTotals` 要接**：这两个的语义不同。
- 余额是**账户状态**（全局、时点无关）→ 必须全量。
- 日/月合计是**当前列表视图的读数**（页头必须与列表一致）→ 必须跟随筛选。若 `monthTotals` 也读全量，就会出现「筛选到某分类后列表只有 3 行，页头却仍显示整月合计」——用户会立刻认为统计坏了。

三者都是**纯函数 + 只读**：不写任何字段，不接受外部可变状态（`acctBalance` 读 `data` 但只读；另两个只读入参）。

### 5.2 全站调用方清单（穷举，禁止新增第 4 个消费口径）

| 调用方 | 位置 | 用法 |
|---|---|---|
| `billflowHTML` 页头 | T03 | `monthTotals(rows)` |
| `billflowHTML` 组头 | T03 | `dayTotals(rows)` |
| `accountBalHTML` 账户卡片 | T03 | `acctBalance(acc.id)` |
| `ROLLUPS.account` 账户详情派生区 | T01 | `acctBalance(r.id)` |
| `billstatHTML` 统计视图 | T03 | `monthTotals(rows)` + 按维度分组求和（**不另写求和**，用 `billSumBy(rows,key)` 复用同一 `dir` 过滤规则） |
| `billHeadHTML` 记一笔后回到列表 | T04 | 无（走 `refreshAll`，自动重算） |

> 「写回」的物理防线：`data.billing.accounts` 的字段集里**没有** `balance` 键，且 `SCHEMA.account` 没有余额字段 → 通用编辑器根本渲染不出一个"余额"输入框，用户与代码都没有写入通道。验收里用「导出 JSON 里 account 记录不含 balance/合计字段」卡死（PRD B-05 判据④）。

---

## 六、页面与视图登记

### 6.1 `PAGES` 新条目（字面量，追加在 `{id:'settings'...}` 之后、`]` 之前）

```
// 【v73·记账】独立模块，挂在新增的「生活」分组（不并入任何既有组，见 GROUPS）。
//   ① flow 是**默认视图**，也是 pageForDs('entry')/viewForDs('entry') 的命中项 → 它必须有 newDef；
//   ② accounts / books 各带 newDef（新的账户 / 账本），stats 是只读聚合（无 ds，不抢归属页）；
//   ③ 四个视图 type 全部是**新增 type**，必须在 viewBodyHTML 里登记（漏登 = 静默变表格）。
//   ④ 刻意不声明 p.sel：账本切换是页级弹层（P1），页级下拉会与视图筛选条打架。
{id:'billing',label:'记账',icon:'brief',group:'生活',eyebrow:'钱去哪了',desc:'按日期看流水，账户余额与当月收支全部由流水派生，不手填任何统计值',views:[
  // 月游标走 ui.bm（纯内存态，与 ui.vmode 同口径：刷新回到本月）
  // noNew:true → 抑制卡片头的通用「新建流水」钮（见 6.5）：本页的流水录入入口**只留**
  //   悬浮 FAB（见 4.6，它满足 PRD G1：金额是第一焦点）。通用编辑器金额排第 4 位、
  //   自动聚焦会落在日期上，不满足 G1，所以不做第二入口。
  {key:'flow',label:'流水',type:'billflow',ds:'entry',noNew:true,
    filter:function(r){return String(r.date||'').slice(0,7)===billMonthCur()},
    // amount 用 ''（空）不用 0：空与 0 是两回事（0 分是合法金额）。新记录在用户填金额前不算一笔账，
    //   dayTotals/monthTotals 对 '' 走 Number(v||0)=0，不会被算进合计，也不会报错。
    newDef:function(){return{date:todayStr(),dir:'out',amount:'',
      accountId:billDefaultAcct(),ledgerId:billDefaultLedger(),
      categoryId:'',toAccountId:'',src:'手动',note:'',time:''}}},
  {key:'accounts',label:'账户',type:'accountBal',ds:'account',
    newDef:function(){return{name:'',tail:'',kind:'储蓄卡',opening:0,note:''}}},
  {key:'stats',label:'统计',type:'billstat'},
  {key:'books',label:'账本',type:'books',ds:'ledger',
    newDef:function(){return{name:'',icon:'page',order:0}}}]}
```

配套三个小函数（放在 `acctBalance` 同区）：

```
// 月游标：'YYYY-MM'。空/脏值 → 本月（与 vmodeOf 的"读侧回落安全值"同风格）
function billMonthCur(){
  var m=String(ui.bm||'');
  if(/^\d{4}-\d{2}$/.test(m))return m;
  return todayStr().slice(0,7);
}
// 默认账户 / 账本：设置项（P1）优先，否则第一条（P0 不住在 settings 里，避免动空数据白名单）
function billDefaultAcct(){return (data.billing.accounts[0]||{}).id||''}
function billDefaultLedger(){return (data.billing.ledgers[0]||{}).id||''}
```

`ui` 新键按 `ui.setTab` 的**先行先例**（~1073）另起一行追加（那个 `var ui={...}` 字面量的精确形态被静态断言锚着，不能在字面量里加键）：

```
// 【v73·记账】月游标（纯内存态：不持久化、不进 data，刷新回到本月）
ui.bm='';
```

### 6.2 `GROUPS`

```
var GROUPS=['成长','角色','内容','系统','生活'];
```

### 6.3 最终侧栏顺序（自上而下）

```
仪表盘
成长：行动 · 打卡 · 番茄钟 · 任务 · 习惯 · 作息 · 关卡 · 复盘 · 校准区 · 倒数纪念日
角色：角色素质 · 角色成就 · 角色结局
内容：图书馆 · 知识库 · AI问答 · 主题库 · 内容创作
系统：数据与设置
生活：记账                                         ← 唯一新增
```
既有 4 组、20 页的位置与相对顺序**逐字未动**（PRD B-12 判据②）。

### 6.4 计数

| 项 | v72 | v73 |
|---|---|---|
| 页数 | 20 | **21** |
| 视图数 | 51 | **55** |

### 6.5 抑制重复新建入口（`mainCardAction` 的一行闸门）

`mainCardAction(p,v)` ~5130 对任何带 `ds` 的视图都会输出「新建<ds>」钮（v72 需求 B 的按钮对调）。流水视图若保留它，本页会出现**三个**新建入口：页头「快速新增」（全局机制，每页都有，无法也不该按页屏蔽）+ 卡片头「新建流水」+ 悬浮 FAB「记一笔」。

改法（**单行语句**，这是硬要求）：

```
function mainCardAction(p,v){
  if(v&&v.noNew)return '';          // 【v73】声明了 noNew 的视图不出通用新建钮（本页有专用录入入口）
  if(p.id==='home')return '';
  ...
```

⚠️ 三条约束：
1. **必须写成一行**。data.js ~3132 用 `function mainCardAction\(p,v\)\{[\s\S]*?\n\}` 截取函数体（非贪婪到第一个 `\n}`），写成多行 `if` 块会让截取提前结束，`b.indexOf('data-act="new" data-ds="')` 变成 `-1` → 误红。
2. **只在 `noNew` 为真时生效**：既有 20 个视图都没有这个键 → 行为逐字不变（N6 满足）。
3. 同时要压制**页头**的「快速新增」是不可能的（它由 `pageHasDs` 决定，属全站机制）。接受它：它在每一页都存在，用户已有认知；且它弹出的类型面板里没有「流水」（`QUICK_OPTS` ~6594 未登记 entry），不会误导。


---

## 七、v72 体系接入：具体登记值

### 7.1 `viewBodyHTML` 分派（**本设计最危险的一处**）

在 ~6333 `if(v.type==='countdown')return countdownHTML(v);` 之后、`return tblHTML(v);` **之前**插入：

```
  // 【v73·记账】四个新视图型。⚠️ 必须插在末条 return tblHTML(v) **之前** ——
  //   漏插的后果不是报错，而是被当成表格渲染（看起来正常、语义全错），不抛错不白屏。
  //   ⚠️ 也**不能**做成"形态"（VMODES）：data.js 硬锚 VMODES 恰 6 项，且形态语义是"临时换视角"，
  //     而 flow 是这个模块的主界面。
  if(v.type==='billflow')return billflowHTML(v);
  if(v.type==='accountBal')return accountBalHTML(v);
  if(v.type==='billstat')return billstatHTML(v);
  if(v.type==='books')return booksHTML(v);
```

`viewDesc` 追加（~5117 后）：

```
    billflow:'按日期倒序的流水，组头是当天收支小计，页头是当月合计',
    accountBal:'每个账户的当前余额（期初 + 全部账本收支，纯派生）',
    billstat:'当月按分类 / 账户 / 账本看钱花在哪，占比由流水现算',
    books:'账本列表：一个账本是一组流水的归属，不等于一个账户',
```

### 7.2 `VFILTER_EXTRA`（**必须写在同一行内**）

```
var VFILTER_EXTRA={idea:['stage'],routineplan:['dayType'],routineitem:['planId'],achieve:['rarity','unlocked'],topic:['color'],entry:['dir','accountId','categoryId'],billcat:['dir']};
```

- `ledgerId` **刻意不登记**（理由见 C 节）。
- `account.kind` 走通用「类型」维度，无需登记。
- ⚠️ 这个常量被 data.js ~3138 **整行精确锚定** → 必须同步改断言（见「九」）。
- ⚠️ 写成一行还因为：data.js 有一条按「行首空白 + `idea:[`」全文计数的断言（~4003 注释所述），把表拆行会让 `idea:[` 独占一行而误报。

### 7.3 `LABELERS` / 图标 / 移动端

见 2.8（LABELERS · SECT2 · ROLLUPS）、D 节（图标 32 个名字）、E 节（`MOBILE_WRITE.entry='*'` + `MOBILE_CREATE.entry=1`，其余三个不加）。

### 7.4 需要一个「按方向过滤的分类下拉」（给「记一笔」弹层）

SCHEMA 的 `options:function(){...}` **是无参**的 —— 拿不到本记录的 `dir`，所以通用编辑器里分类下拉**不做方向过滤**（列全部 20 项）。PRD B-06 判据②「支出表单只列出支出方向分类」由**「记一笔」弹层**满足（它是自定义弹层，可按 `ui.billDir` 现算）：

```
function billCatOptsFor(dir){
  return data.billing.categories
    .filter(function(c){return !c.archived&&(!dir||c.dir===dir)})
    .map(function(c){return{value:c.id,label:c.name||'未命名'}});
}
```

> 为什么不去改 `fieldOpts` 支持"按记录取参"：那要动 `SCHEMA` 的字段协议 + 全站 20 多处调用点，是改产品模型；而 PRD 要的只是两个表单的正确性。

### 7.5 排除 `entry` 的「截止态」维度 —— 【已裁决：采用排除】

`vfilterDimsOf` ~4057 现状：

```
  if(DATE_F[ds])out.push({key:'due',label:vfilterLabel('due'),opts:DUE_STATE_OPTS});
```

改成：

```
  // 【v73·记账】流水不参与「截止态」：一笔 2020 年的支出被判「逾期」是语义错误
  //   （逾期/今天/未来这组语义属于"要做的截止事项"，不属于"已经发生的账"）。
  //   ⚠️ 这里刻意用字面量 'entry' 而不是新常量：本函数被 data.js 用固定依赖表
  //      new Function('pageSelKeys','fieldByKey',... ) 编译（~2504），
  //      任何新增的全局标识符都会 ReferenceError → 整段断言假红。
  if(DATE_F[ds]&&ds!=='entry')out.push({key:'due',label:vfilterLabel('due'),opts:DUE_STATE_OPTS});
```

**必须能被断言咬住**（你点名的要求）——新增断言 A21，**双向**：

| 方向 | 断言 | 咬住什么 |
|---|---|---|
| 正向 | `vfilterDimsOf({ds:'entry',key:'flow'})` 的 dims 里 **没有** `key==='due'` | 将来有人把排除删掉/改成 `if(false)` |
| 反向 | `vfilterDimsOf({ds:'daily',key:'daily'})` 与 `{ds:'task',key:'tasks'}` 的 dims 里**必须有** `key==='due'` | 将来有人为了过掉正向断言，把 `DATE_F[ds]` 整条分支删了 —— 单靠正向断言，这个变异是**存活的** |

> 这就是必须"双向"的原因：只断言"entry 没有 due"，`if(false)` 与"整条删除"两种变异都能通过；补上反向断言后，两种都被杀。

### 7.6 `billcat.dir` 创建后不可改 —— 【已裁决：(a) + 三行写回拦截】

**先更正一件事**：你说的"编辑器保存时"在这套代码里**不存在**。实测 `modalsave` (~6955) 与 `detaildone` (~6959) 都只有 `doSave(); closeModal();` —— `doSave()` 是**落盘**（写 localStorage / 文件），不是"提交字段"。字段是**即写式**的：`document.addEventListener('change'|'input')`（~7322–7323）→ `onChange`/`onInput` 里直接 `rec[k]=…; touch(rec); scheduleSave();`。
所以「保存时忽略 `dir` 改动」没有落点；**落点必须是写回分支**。

`dir` 是 `<select>`（`panelInput` ~6482 渲染，带 `data-pf`），select **只触发 `change`、不触发 `input`** → 只需在 `onChange` 的 `data-pf` 分支（~7194–7213）加三行，一处覆盖全部编辑路径：

```
  var k=el.getAttribute('data-pf');
  if(k&&ui.sel){
    if(!fieldWritable(ui.sel.ds,k))return;
    var rec=findById(dsList(ui.sel.ds),ui.sel.id);if(!rec)return;
    var f=fieldByKey(ui.sel.ds,k);
    // 【v73·记账】分类方向创建后不可改：已有记录 → 忽略本次改动并回显原值（不报错、不拒绝整条保存）
    if(ui.sel.ds==='billcat'&&k==='dir'&&rec.dir&&rec.dir!==el.value){
      el.value=rec.dir;toast('分类方向创建后不可改，需要换方向请新建一个分类');return;
    }
    rec[k]=billFieldVal(f,el);
    ...
```

三条口径（照抄）：
1. **静默拦 + 视图回弹**（`el.value=rec.dir`），不是报错弹窗、不是拒绝保存 —— 用户可能只是误触。
2. **只在"已有记录"时拦**（`rec.dir` 非空）：新建分类必须能选方向。
3. **不动字段协议**：没有 `f.locked`、没有改 `panelInput`。

**残余漏洞（必须写清，不要假装没有）**：这条防线只覆盖**编辑器路径**。以下两条路径仍可改方向，且**无技术防线**：
- **导入 JSON**（`importJSON`）：整库替换，不做逐字段校验；
- **云同步合并**（`syncMergeList` 的 B 型三选一）：远端记录整体胜出。
两者的共同特征是"整条记录级替换"，逐字段拦截要动同步引擎与导入管线 —— 那是另一轮决策。**P0 接受这个漏洞**，靠验收口径兜（PRD 4.2 的"创建后不可改"作为产品约定 + 本节的编辑器拦截作为主要防线）。

---

## 八、任务分解（5 个任务 / 3 个阶段）

> 硬约束：单文件单 IIFE、无模块边界，**只能有一个写入者**（并行编辑同一文件必冲突）。
> 所以 5 个任务定义为**串行可执行的有序步骤**，其中 T02∥T03 允许由同一人在同一轮里交替推进（接口在 T01 冻结）。

### 阶段一 · 数据契约（先冻结名字，后面全部对齐）

#### T01 数据契约与六处登记（P0）
- **目标**：4 个数据集在 STRUCT / SCHEMA / TITLE / DATE_F / SYNC / seed / 概览 全部就位，`money` 类型与解析/显示函数可用。完成后「存了看得见、导得出、同步得过去、概览有行、清空示例后仍能记账」。
- **涉及函数/常量**：`BILL_DIRS` `BILL_ACCT_KINDS` `BILL_SRC` `BILL_CATS_OUT` `BILL_CATS_IN`（新增顶部常量）· `STRUCT.groups.billing` · `SCHEMA`(4) · `billLedgerName/billAcctName/billCatName/billLedgerOpts/billAcctOpts/billCatOpts` · `TITLE` `TITLEFN.entry` `DATE_F` · `SYNC_TYPES` `SYNC_DSMAP` · `seed()`（~1444 之后追加）· `setOverHTML` · `SECT2` · `LABELERS` · `ROLLUPS.account` · `parseCents` `fmtCents` `billFieldVal` `normMoneyFields` · `normalize`(1 行调用) · `pickIcon` · `sortableKeys` `cmpBy` · `QUICKADD_SKIP`
- **验收**：
  1. `node _qa/data.js` 全绿（含本轮新增静态断言）；
  2. 全新 `emptyData()` 后 `data.billing.{ledgers,accounts,categories,entries}` 均为 `[]`；
  3. **`clearSample()` 后** `categories.length===20`、`ledgers.length===1`、`accounts.length===2`、`entries.length===0`；
  4. 导出 JSON 含 4 个数据集，且 account 记录**无** balance 字段；
  5. `parseCents`/`fmtCents` 12 条行为断言全绿（含 `'17.68'→1768`、`1e3→null`）。
- **依赖**：无

### 阶段二 · 口径与视图（T02 与 T03 可交替推进）

#### T02 派生值唯一口径（P0）
- **目标**：`acctBalance` / `dayTotals` / `monthTotals` / `billSumBy` 四个纯函数就位，全站只有这一份求和服务。
- **涉及函数**：`acctBalance` `dayTotals` `monthTotals` `billSumBy` `billMonthCur` `billDefaultAcct` `billDefaultLedger` `ui.bm`
- **验收**：
  1. 期初 1000.00 → 支出 17.68 → `acctBalance===98232`（982.32 元）；删该笔 → 回 `100000`；
  2. 转账 100.00 从 A 到 B：A −10000、B +10000、`A+B` 守恒；
  3. **同一账户在两个账本下 `acctBalance` 完全相等**；
  4. `dayTotals` 的 `move` 不计入 in/out；
  5. 100 笔 0.01 → `monthTotals(rows).out===100`；
  6. 全库 grep：`Σin − Σout + Σmove` 这条公式**只出现 1 次**（`acctBalance` 内）。
- **依赖**：T01

#### T03 渲染器与 `money` 三处接线（P0 + P1 视图壳）
- **目标**：4 个渲染器可用；`money` 在编辑器 / 表格 / 手机只读三处显示一致；`viewBodyHTML` 分派就位。
- **涉及函数**：`billflowHTML` `billHeadHTML` `accountBalHTML` `billstatHTML` `booksHTML`（新增）· `viewBodyHTML`(+4) · `viewDesc`(+4) · `cellHTML` `panelInput` `roFieldHTML`（money 分支）· `barHTML` 复用
- **验收**：
  1. 探针渲染 4 个视图：无 `undefined` / `NaN` / `[object Object]`，`<div>` 自平衡；
  2. 录 3 天 × 2 笔（1 收 1 支）→ 3 个日期组、每组组头「收/支」与手算一致、页头月合计 = 各组之和；
  3. 页头「支」不含转账金额；
  4. 同一个 `amount` 在表格单元格 / 详情面板输入框 / 手机只读三处显示**逐字相同**；
  5. 空数据 → `emptyText` 文案（有筛选时换文案）。
- **依赖**：T01、T02

### 阶段三 · 接入与终验

#### T04 页面登记与交互（P0）
- **目标**：侧栏出现「生活 → 记账」；悬浮 FAB 可用；「记一笔」弹层闭环；删除确认按宽度分叉；分类方向不可改；手机可记账。
- **涉及函数**：`PAGES`（1 页 4 视图字面量）· `GROUPS` · `mainCardAction`（单行 `noNew` 闸门）· `bodyHTML`（1 行 FAB 挂载）· 新增 `billFabHTML` · `<style>` 末尾 3 条 FAB 规则 · `renderModal`(+`billnew`/`billbook`) · 新增 `billNewHTML` `billBookHTML` `billSubmit` `billNewOpen` · `onClick` 分支（`billnew` `bmprev` `bmnext` `bmtoday`）· `onChange` 的 `data-pf` 分支（3 行 `dir` 拦截）· `delRec`（条件化 confirm）· `MOBILE_WRITE` `MOBILE_CREATE` · `billCatOptsFor`
- **验收**：
  1. 侧栏「生活」组在**最末**，其下「记账」可点；既有 20 页位置顺序不变；
  2. **FAB**：记账页 4 个视图都能看到；渲染在视口右下（滚动页面时位置不动）；侧栏抽屉展开时被压住（z 55 < 60）；打开弹层时被遮罩盖住（z 55 < 80）；**宽屏打开右侧详情面板时隐藏**；触控区 ≥44px；`env()` 不支持时仍贴在底部 20px（不能跑到顶部）；
  3. 点 FAB → 弹层 300ms 内可见且金额框已聚焦（`renderModal` 的 `data-autofocus` ~6683 自动满足）；只填金额可保存；金额空/0 时保存钮禁用；
  4. 保存后列表出现该笔、落在今天那组、页头合计同步变；
  5. 手机宽度（≤820）：可新建/改金额/删；**账户/分类/账本**页显示只读横幅且无新建钮；
  6. 宽屏删除 entry 不弹确认、窄屏弹确认；其它数据集两种宽度都弹（行为不变）；
  7. **`billcat.dir` 不可改**：新建分类能选方向；已有分类在编辑器里改方向 → 下拉**回弹原值** + toast 提示，且 `rec.dir` 不变（导出 JSON 复核）；
  8. 翻月后页头与列表同步，跨年边界（12 月 → 次年 1 月）正确。
- **依赖**：T03

> **【裁决 2 落地后 T04 变重了，重在三处】**
> 1. **新增 CSS 块（项目第 5 处 `position:fixed`）**：`.bill-fab` + `:hover` + `.nt.detail-open .bill-fab{display:none}`。风险点不是"画出来"，而是 **z-index 层级关系**（必须 55，落在 `.nt-side`60 / `.modal-backdrop`80 / `.toast`100 之下）与 **`env()` 的降级写法**（`bottom` 必须写两遍，否则不支持 `env()` 的环境会把按钮甩到视口顶部）。这两条全靠人眼审，测试只能断言 CSS 文本。
> 2. **多一个既有函数的改造点**：`bodyHTML` 插 1 行。它被两条断言锚着（`data.js:1349` 前 120 字符 `mustNot`、`data.js:1380` 前 600 字符 `must`）。实测当前余量 195/600 → 加 45 字符后约 240，安全但**不能在这个函数里再多写注释**（注释也算字符）。
> 3. **`onChange` 里插 3 行 `dir` 拦截**：`onChange` 是全站**所有**字段写回的唯一入口（~7194），在它里面加记账专属分支，是本节唯一"改既有热点函数"的地方。必须严格限定 `ui.sel.ds==='billcat'&&k==='dir'`，且**放在 `rec[k]=billFieldVal(...)` 之前**（放在之后就改不动了，值已经写进去）。
>
> 三处都不构成新任务：CSS 与 `billFabHTML` 天然属于"页面与交互"，`dir` 拦截也只在编辑器里才需要 —— 与「记一笔」弹层同属 T04 的范围。**任务数仍是 5 个 / 3 个阶段不变。**

#### T05 测试同步与终验（P0）
- **目标**：把规格钉进测试：既有锚点更新 + ≥14 条新断言 + 变异自证 + 指纹刷新。
- **涉及文件**：`_qa/data.js` `_qa/port26.js` `_qa/port27.js` 新增 `_qa/mut33.js` `_qa/mut33_dyn.js`，记录 `release/` 指纹
- **验收**：全部套件 0 fail；新增静态变异「被杀/总数」= 全杀；动态变异同；`wc -l` / 字节数 / md5 / LF 校验入档。
- **依赖**：T01、T02、T03、T04

### 8.1 依赖图

```mermaid
graph TD
  T01["T01 数据契约与六处登记<br/>STRUCT/SCHEMA/TITLE/DATE_F/SYNC/seed/概览<br/>money 类型 + parseCents/fmtCents"]
  T02["T02 派生值唯一口径<br/>acctBalance/dayTotals/monthTotals"]
  T03["T03 渲染器 + money 三处接线<br/>billflow/accountBal/billstat/books"]
  T04["T04 页面登记与交互<br/>PAGES/GROUPS/记一笔/FAB/白名单/删除确认/dir 拦截"]
  T05["T05 测试同步与终验<br/>锚点更新 + 新断言 + 变异 + 指纹"]
  T01 --> T02
  T01 --> T03
  T02 --> T03
  T03 --> T04
  T01 --> T05
  T04 --> T05
```

### 8.2 为什么这个顺序风险最低

1. **T01 先冻结所有"名字"**（4 个 ds 名、4 个 view type 名、3 个函数签名、词表常量）。
   项目里最贵的返工不是写代码，而是**改名**：`ds` 名同时出现在 `STRUCT`/`SCHEMA`/`TITLE`/`DATE_F`/`SYNC_TYPES`/`SYNC_DSMAP`/`LABELERS`/`SECT2`/`seed`/`setOverHTML`/`MOBILE_*` 十一处，改一处漏一处就是静默失效。冻结在第一步，后面所有步骤只做"消费"，不再产生新名字。
2. **T02 在 T03 之前**：渲染器是纯 DOM 拼装，真正会算错的是求和与余额。若先写渲染器，小计口径会被 DOM 结构反推着长（"组头要显示两个数" → 顺手在渲染器里 `+=`），**派生值就永久散落在渲染器里**，这正是 PRD 4.5 明令禁止的。先有纯函数，渲染器只剩字符串拼接，口径无处可躲。
3. **T03 在 T04 之前**：T04 的验收全是"点一下看到什么"，它必须有一个能渲染的视图才能验。反过来先做页面登记，会得到"21 页 55 视图但 4 个视图全被渲染成表格"的状态（0.1 的静默兜底），看起来进度更早、实际归零。
4. **T05 独立成任务且列 4 条依赖**：本项目的历史教训是"测试跟着代码顺手改"，结果是锚点被改到"永远通过"。把测试同步单列，强制它作为一个**有验收门槛的交付物**（变异自证必须全杀），而不是附属动作。
5. **可压缩的两条路径**：T02∥T03 可由一人交替推进（两者共享的只有 `fmtCents`，T01 已冻结）；T05 的新断言可在 T01 完成后就开始写（红灯驱动）。墙钟时间可从 5 步压到 4 步，但**依赖关系不变**。

---

## 九、测试同步清单

### 9.1 会打红的既有断言（文件:行 + 现有锚点 + 改成什么）

| # | 文件:行 | 现有锚点 | 改成 |
|---|---|---|---|
| 1 | `_qa/data.js:849` | `(s.match(/\n\{id:'\w+',label:/g)||[]).length===20` | `===21`，文案改「PAGES 现 21 条（v73 新增 billing 记账页）」 |
| 2 | `_qa/data.js:857-858` | `PAGES_TOP=[...20 个 id]` | 末尾追加 `'billing'` |
| 3 | `_qa/data.js:864` | `PAGES 顶层 id 精确序列（20 页）` | 文案「21 页」，序列含 `'billing'` |
| 4 | `_qa/data.js:865` | `ids.length===20` | `===21` |
| 5 | `_qa/data.js:870` | `ids[gi+10]==='quality'` | 不变（billing 追加在**最末**，成长组之后仍是 quality）✅ 需复核 |
| 6 | `_qa/data.js:873-875` | `ids.slice(gi+10)` 等于 9 个 id | 等于同样 9 个 + `'billing'`（10 项） |
| 7 | `_qa/data.js:1855` | `parts.length===20` | `===21` |
| 8 | `_qa/data.js:1857` | `total===51` | `===55`，文案改「49 − nearlv + 3 + 4（记账四视图）」 |
| 9 | `_qa/data.js:380` | `gLine==='var GROUPS=[\'成长\',\'角色\',\'内容\',\'系统\'];'` | 追加 `,'生活'`（**逐字**） |
| 10 | `_qa/data.js:3138` | `VFILTER_EXTRA` 整行 5 个 ds | 追加 `entry:['dir','accountId','categoryId'],billcat:['dir']`（同一行） |
| 11 | `_qa/data.js:3151` | 反向「monthly/weekly/mediaplatform 不得进 VFILTER_EXTRA」 | 保留，正则不受影响 ✅（复核即可） |
| 12 | `_qa/data.js:1011-1014` | `SYNC_TYPES` 逐路径清单（手写 20 条） | 追加 4 条 `billing/*` |
| 13 | `_qa/data.js:1020` | `SYNC_DSMAP` 收尾锚 `...'countdown/items':'anniversary'};` | 收尾改为 `'billing/ledgers'...'billing/entries':'entry'};`（**尾部锚必须改，否则必红**） |
| 14 | `_qa/data.js:1151-1152` | `emptyData settings 十一键` 精确正则 | **P0 不改**（零新增 settings 键）→ 应保持绿。若 P1 加键，此处与 `SET_KEYS`（~2994）同步改 |
| 15 | `_qa/port26.js:121` | `st.totalViews===51&&st.pageCount===20` | `55` / `21` |
| 16 | `_qa/port26.js:127,133` | 放行视图数 / 无维度视图数（**动态算**） | 无需改，但必须**实测复核**：entry 3 维（裁决 1 排除 due 后）+ billcat 1 维会让 `barViewCount` 上升 |
| 17 | `_qa/port27.js:107` | `me.views===51&&me.pages===20` | `55` / `21` |
| 18 | `_qa/port27.js:108` | `sw.viewCount===51` | `===55` |

> ⚠️ 第 13 条最容易被漏：它是**尾部锚**（以 `};` 结尾），只要在 `SYNC_DSMAP` 里追加任何键就必红。
> ⚠️ `data.js:891-898`「全仓代码行无写死的页数」会自动兜住任何遗忘的文案（如 `desc:'21 个页面'`）—— 新页 `desc` 里**不准**写页数/视图数。
> ✅ **两条「不该红」的锚点（必须保持绿，实测余量已核）**：`data.js:1349`（`bodyHTML` 前 120 字符内不得出现 `overviewStripHTML(p)`）与 `data.js:1380`（`bodyHTML` 的 `{` 到 `return h+pageGridHTML(...)` 不得超过 600 字符，当前 **195**，加 FAB 一行约 240）。
> ✅ **第 19 项是"复核项"而不是"预判红项"（裁决 1 引起的）**：`port26.js` 若存在「entry 应有 4 个筛选下拉」之类的**硬数字**就必须改 —— 实测 port26/port27 的相关计数都是**动态算**（`st.dsViews-1`、`barViewCount`），无硬编码，故只需在 T05 里实测复核、不需预先改代码。若 T05 实测发现红，按 9.1 的格式补一行。

### 9.2 必须新增的断言（**23 条**：原 19 + 反向守护 1 + 三条裁决各 1）

| # | 断言 | 能咬住什么 |
|---|---|---|
| A1 | `STRUCT.groups.billing` 精确等于 `['ledgers','accounts','categories','entries']` | 漏键 / 键序被改 / 组名拼错 → 空数据与种子派生全错 |
| A2 | 4 个 `SCHEMA` 条目的**关键字段逐条**锚到 label（`entry.amount`/`entry.dir`/`account.opening` 等 10+5+6+3） | 字段被删/被改名 → 编辑器静默少一个输入框 |
| A3 | 全库 `type:'money'` **恰出现 2 次**（`entry.amount` / `account.opening`） | 有人顺手把别的字段改成 money（或漏改回 number）→ 单位翻车 100 倍 |
| A4 | `TITLE.ledger/account/billcat` + `TITLEFN.entry` + `DATE_F.entry==='date'` | 详情标题空白 / 日历落不了格 / 排序没有主日期 |
| A5 | `SYNC_TYPES` 四条 `'billing/*':'B'` + `SYNC_DSMAP` 四条 | 漏登 → 云同步静默跳过（不报错） |
| A6 | `seed()` 里 billing 种子段的位置**在** `sample` 标记循环之后（结构锚：billing 段 index > 循环 `x.sample=true` 的 index） | 有人把种子挪到循环前面 → 清空示例把内建分类删掉、模块变空 |
| A7 | `BILL_CATS_OUT.length===14` / `BILL_CATS_IN.length===6`，且两表 `name` 与 PRD B-06 逐字一致 | 内建分类数量/名称漂移 |
| A8 | `setOverHTML` 含 `['账本'/'账户'/'分类'/'流水'` 四项（文案与 PRD B-10 判据① 逐字一致） | 概览漏行（用户无法确认数据进库） |
| A9 | **唯一口径**：全库正则 `opening` 参与的求和只出现 1 次（`acctBalance` 内）；且 `data.billing.accounts` 的 SCHEMA **无** `balance` 键 | 「派生值被优化成存储字段」这条历史返工 |
| A10 | `parseCents` 行为 12 例：`'17.68'→1768` `'17.6'→1760` `'0.10'→10` `'1.005'→null` `'1e3'→null` `'12..5'→null` `'.5'→null` `'-17.68'→-1768` `'¥1,768.00'→176800` `''→''` `'0'→0` `'   7   '→700` | 这 12 例测的是**解析契约**（非法输入必须拒绝 / 补零 / 负数 / 千分位 / 空≠0），**不是浮点精度**。⚠️ 原稿写"能咬住 `Math.round` 的浮点坑"是错的：`Math.round(元*100)` 在本输入域内正确（见 3.2），用它当变异是**等价变异体、杀不死**。真正能咬住精度坑的变异是「朴素 `Number()*100` **去掉小数位校验**」或「把 `Math.round` 换成 `Math.floor`/`parseInt`」（后者 0~200 元区间即有 1145 个错例，`'0.29'→28`、`'1.15'→114`）—— 这两个变异已进 9.3 |
| A11 | `fmtCents` 5 例：`1768→'17.68'` `100→'1.00'` `0→'0.00'` `-1768→'-17.68'` `123456789→'1,234,567.89'` | 显示与存储不同源（两套换算） |
| A12 | `acctBalance` 行为：期初 100000 + 支出 1768 → 98232；删后回 100000；转账守恒；**跨账本一致** | 余额跟随了列表筛选（最常见的认知错误） |
| A13 | `dayTotals` / `monthTotals` **排除 move**（造 1 笔 move 后 in/out 不变） | 转账被算进支出合计（PRD B-08 判据①） |
| A14 | `viewBodyHTML` 里 4 条新分支的 index **全部小于** 末条 `return tblHTML(v)` 的 index | 0.1 的静默兜底（非法 type 变表格） |
| A15 | `modeHTML` 末条仍为 `return ''`（既有），且 `VMODES.length===6`（既有） | 有人把 billflow 做成第 6/7 种形态 |
| A16 | `VFILTER_EXTRA` 含 `entry:['dir','accountId','categoryId']`，且**反向**不含 `ledgerId` | 账本在两个入口各有一套状态（筛选条 vs 弹层） |
| A17 | `MOBILE_WRITE.entry==='*'` + `MOBILE_CREATE.entry===1` + **反向** `account/billcat/ledger` 三者均不在两表 | 手机把结构配置也放开（改一次影响全部历史流水） |
| A18 | `labelOf('entry','dir','out')==='支出'` / `'move'==='转账'`（行为），且 `LABELERS.entry.dir` 已登记 | 列表显示原始英文值（`topic.color` 那类已知限制重演） |
| A19 | 工程红线：`=>` / `const ` / `let ` / 反引号 **各 0 次**；文件行尾全 LF（无 `\r`）；`wc -l`、字节数、md5 入档 | ES5 与单文件红线（既有 R1 自动覆盖，但因新增注释多，必须显式复核） |
| A20 | **反向 N6 守护**：既有 20 页 / 51 视图的 `PAGES` 条目、既有 `SCHEMA` 条目、既有 `MOBILE_*` 键、既有 `VFILTER_EXTRA` 旧键、`VMODES`/`MODE_OPTS` **一字未变**（对旧基线的关键行做快照字符串比对） | PRD N6「不许顺手优化既有模块」—— 这是唯一能自动化的守门方式 |
| **A21**〔裁决 1〕 | **双向**：`vfilterDimsOf({ds:'entry',key:'flow'})` 的 dims **无** `due`；**且** `{ds:'daily'}` / `{ds:'task'}` 的 dims **有** `due` | 正向咬"删掉排除/改成 `if(false)`"；反向咬"为了过正向断言把 `DATE_F[ds]` 整条分支删了"—— **单条正向断言杀不掉后者**，故必须双向 |
| **A22**〔裁决 2〕 | `.bill-fab` 的 `z-index:55` 且 **同时**断言 55 < `.nt-side` 的 60、< `.modal-backdrop` 的 80、< `.toast` 的 100（从 CSS 文本解析三个值做数值比较）；`.nt.detail-open .bill-fab{display:none}` 必须存在；`bodyHTML` 含 `if(p.id==='billing')h+=billFabHTML();`；**反向**：其余 19 个页面的 HTML 里 `.bill-fab` 零命中；`bill-fab` 的 `min-width/min-height` ≥ 44（触控区） | 遮挡与漏页：z-index 被调高会盖住侧栏/弹层/toast；少了 `detail-open` 那条规则 FAB 会压在右侧编辑表单上；`bodyHTML` 那行写成无条件会让 FAB 出现在全部 21 页 |
| **A23**〔裁决 3〕 | `onChange` 的 `data-pf` 分支里 `billcat`+`dir` 拦截**存在**，且**位置在** `rec[k]=` 赋值**之前**（用 index 比较）；**行为**：对已有分类改 `dir` 后 `rec.dir` 不变、`el.value` 回弹；**反向**：新建分类（`rec.dir===''`）时**能**正常写入 | 位置写错（放在赋值之后）= 拦截完全无效但测试若只断言"存在"仍会绿；少了 `rec.dir` 非空判据会让新建分类选不了方向 |

### 9.3 变异自证

- 新增 `_qa/mut33.js`（静态变异）：对 A1–A23 每条构造至少 1 个"应被杀死"的源码变异（删分支 / 改常量 / 把 billing 种子挪到 sample 循环前 / 把 `ledgerId` 塞进 VFILTER_EXTRA / 把 `ds!=='entry'` 改成 `if(false)` 或整条删掉 / 把 `.bill-fab` 的 z-index 改成 65 / 删掉 `.nt.detail-open .bill-fab` 规则 / 把 `dir` 拦截挪到 `rec[k]=` 之后 …）。

  **`parseCents` 的精度变异（已按实测更正，别再用错的那个）**：
  - ✅ **能杀死**：① 把 `parseCents` 换成「朴素 `Number(s)*100` 且**去掉小数位校验**」（`'1.005'` 会被接受，且 `'0.29'` 直接产出 `28.999999999999996` 非整数）；② 把 `Number(ip)*100+Number(fp)` 换成 `Math.floor(Number(s)*100)` 或 `parseInt(Number(s)*100,10)`（`'0.29'→28`、`'1.15'→114`，0~200 元区间 1145 个错例）。
  - ❌ **杀不死（等价变异体，禁止写进变异清单充数）**：把 `Number(ip)*100+Number(fp)` 换成 `Math.round(Number(s)*100)` —— 在本输入域内两者**完全等价**（20 万随机样本 0 差异，见 3.2）。写进清单会让"变异全杀"这个门槛变成假的。
- 新增 `_qa/mut33_dyn.js`（动态变异）：`acctBalance` 改成"读 rows"、`dayTotals` 把 move 计入、`billflowHTML` 去掉降序、`delRec` 无条件 confirm、`onChange` 去掉 `rec.dir` 非空判据（让新建分类也选不了方向）。
- 门槛：静态与动态**全杀**（不允许"存活但已知"），与既有 338/338、229/229 同口径。
- **三条裁决的变异是这一轮的重点**：A21 的 `if(false)` 变异、A22 的 `z-index` 变异、A23 的"位置写错"变异，都是**只靠"断言存在"会存活**的类型 —— 必须按 9.2 里写的"双向 / 数值比较 / index 比较"写法实现，否则变异全杀这条门槛是假的。

---

## 十、我认为最容易做错的三件事

### 一、种子里把「分」写成「元」

**后果**：`opening:1000` 想表达 1000.00 元，实际被解释成 10.00 元。整库金额静默缩小 100 倍。更糟的是它**不会报错**：余额显示 `10.00` 看起来完全正常，只有用户核对真实银行卡时才会发现，而那时已经有几十笔流水基于这个错误期初在滚。
更隐蔽的同源问题：有人为了让显示好看，在种子里写 `amount:17.68`（浮点），`normMoneyFields` 的 `Math.round` 把它取整成 `18` —— 直接变成 0.18 元。

**怎么防**：
1. 种子段上方写死一句铁律注释：「**本段所有金额字面量都是整数分，禁止出现小数点**」。
2. 加断言 A3 + 一条**种子专项**断言：正则扫描 `s.billing.` 到 `s.countdown.` 之间的文本，不得出现 `/\bamount:\d+\.\d/` 或 `/\bopening:\d+\.\d/`。
3. `fmtCents` 对非整数入参走 `Math.round` 兜底（不静默截断），并在归一化里把脏值清零而不是存 NaN。
4. 端到端验收写死数字：种子里账户期初必须是 `100000`，页面必须显示 `1,000.00`。

### 二、把「新增 settings 键」当成顺手事

**后果**：`emptyData` 的 `settings` 是**键级白名单**（`normalize` ~1455 用 `Object.keys(b.settings)` 派生）。在 `emptyData` 里加了键却忘了 `SET_KEYS`（~7115），症状是「设置页改了、看着生效了，刷新后回到默认值」——因为 `onChange` 的 `if(!SET_KEYS[key])return;` 把写入**静默丢弃**。反向漏法同样致命：只在 `SET_KEYS` 里加了键而 `emptyData` 没声明，则 `data.settings[key]` 是 `undefined`，`setSelHTML` 的 `selected` 判断永远不命中，下拉显示第一项而不是用户的真实值。
这是 PRD「六处登记」之外的第**七**处，PRD 完全没提。

**怎么防**：
1. **P0 零新增 settings 键**（本设计的取舍）：金额不带 ¥ 是硬编码正是 PRD 决策 6 的默认值；默认账户/账本用"第一条"兜底。少一处登记就少一个静默失效点。
2. P1 要加 `billYen/billAcct/billLedger/billCat` 时，**一次改三处**：`emptyData.settings` 字面量 + `SET_KEYS` + `setOverHTML` 无关但 `setBillHTML` 要新增卡片；并加一条断言「`Object.keys(emptyData().settings)` 与 `Object.keys(SET_KEYS)` 的集合差为 `{name,collectKinds,levelKinds,qaModels,qualityMigratedAt}`」（即：凡是用户可改的都必须在 SET_KEYS 里）。
3. 验收动作固定为「改设置 → 刷新页面 → 值还在」。

### 三、把 `billflow` 当渲染器写，却顺手在两处各算一遍小计

**后果**：组头用一次 `+=`、页头用另一次 `+=`，两处的 `dir` 过滤条件稍有差异（一处忘了排除 `move`、一处把 `toAccountId` 也算进 out），就会出现「3 个组的小计加起来 ≠ 页头月合计」。用户看到的是"这个 App 的账算错了"，而这个模块的**全部价值**就是"账是对的"。而且这种偏差只在有转账时出现，测试里如果没造转账样本，永远发现不了。
同源风险：为了让页头好看，把月合计写进 `data.billing.ledgers[0].monthOut`（"缓存一下性能好"）—— 一次改金额就永久漂移，且导出/同步里多出一个假字段。

**怎么防**：
1. 渲染器**只允许**调用 `dayTotals(rows)` / `monthTotals(rows)`，函数体里**禁止出现任何 `+=` 累加金额**（断言 A9 + 代码评审红线；可用正则扫 `billflowHTML` 函数体内不得含 `amount`）。
2. `billflowHTML` 只调用一次 `rowsOf(view)`，把同一个 `rows` 同时喂给两个派生函数 —— 口径不可能分叉（同源同参）。
3. 断言 A12/A13 必须**包含转账样本**：造 1 笔 `move`，断言「in/out 不变、两个账户余额一增一减、两者之和守恒」。没有 move 样本的余额测试等于没测。
4. 物理防线：`SCHEMA.account` 里没有余额字段 → 通用编辑器根本渲染不出"余额"输入框，写入通道不存在。

---

## 附：三个裁决点的裁决结果（2026-11-04 已全部拍板）+ 三处执行更正

> **本节取代原文的「3 个待裁决点」，不再有待决项。** 三句话版本：
> 1. **`entry` 不参与「截止态」筛选维度**（`if(DATE_F[ds]&&ds!=='entry')`）；
> 2. **做真 FAB**（`z-index:55`，**且宽屏打开右侧详情面板时隐藏**）；
> 3. **`billcat.dir` 创建后不可改**，拦截点在 `onChange` 的**写回分支**（不是"保存时"，本代码无保存钩子）。
>
> 下面三行是裁决与原方案的差异，再往下是**三处执行更正**（都是照抄会踩坑的地方，务必看）。

| # | 裁决 | 落点 | 与本文档原方案的差异 |
|---|---|---|---|
| 1 | **排除 entry 的「截止态」维度**（采用 (b)） | 7.5 / 一·17b / A21 | 原方案是"待裁决"，现改为**执行 `if(DATE_F[ds]&&ds!=='entry')`**，并加**双向**断言 A21（只正向一条杀不掉"整条删掉"的变异） |
| 2 | **做真 FAB，不做页头按钮**（采纳你的理由：4 处 fixed 已核、无底部导航、G1 要单手可达） | 4.6 / 一·24-25 / 6.5 / A22 | 原方案是"视图头＋记一笔"。**三处执行更正见下** |
| 3 | **`billcat.dir` 用 (a) 文档约束 + 三行写回拦截** | 7.6 / 一·26 / A23 | 原方案是"纯文档约束"。**一处事实更正见下** |

### 执行更正 ①（裁决 2）：FAB 会压在右侧详情面板上，必须补一条 CSS

你核过「全库 4 处 `position:fixed`、没有底部导航」——这两点我复核**完全正确**。但还有第三种遮挡你没算进去：
`.nt.detail-open`（~521）把布局变成 `252px | 1fr | 400px`，**宽屏打开右侧编辑面板时，视口右边 400px 就是编辑表单**。FAB 固定 `right:20px` 会浮在表单输入框上方（面板没有 z-index，FAB 的 55 稳赢）。
→ 必须补 `.nt.detail-open .bill-fab{display:none}`（隐藏而不是挪位 —— 挪位会让按钮跳动）。`@media(max-width:1080px)` ~534 已经把 `detail-open` 塌成单列并隐藏面板，所以这条只在 >1080px 生效，窄屏走弹窗本来就不冲突。

另补一条你不一定会想到的 CSS 陷阱：`bottom:calc(20px + env(safe-area-inset-bottom))` 在**不支持 `env()`** 的环境里是**整条声明无效**，`bottom` 会变成 `auto` → 按钮飞到视口顶部。所以 `bottom` 必须**写两遍**（先 `20px`，再 `calc(...)`），靠"后写的无效就保留前一条"降级。

### 执行更正 ②（裁决 2）：FAB 挂在 `bodyHTML` 而不是渲染器里

挂 `billflowHTML` 里的话，切到账户/统计/账本三个视图就没有录入入口。改为 `bodyHTML` 插一行 `if(p.id==='billing')h+=billFabHTML();` → page 级，4 个视图都有。
实测这一行的安全余量：`bodyHTML` 的 `{` 到 `return h+pageGridHTML(...)` 当前 **195** 字符，断言上限 600，加这一行后约 240 ✅。

### 执行更正 ③（裁决 3）：这套代码里**没有"编辑器保存时"这个钩子**

`modalsave`(~6955) / `detaildone`(~6959) 都只有 `doSave(); closeModal();` —— `doSave()` 是**落盘**，不是提交字段。字段是**即写式**的（`change`/`input` → `rec[k]=…` 立即写）。
所以"保存时忽略 dir 改动"没有落点，我把这三行放到**写回分支**：`onChange` 的 `data-pf` 分支（~7194），且**必须在 `rec[k]=` 赋值之前**。`dir` 是 `<select>`、只触发 `change` 不触发 `input`，所以一处就够。
**残余漏洞（已写进 7.6，不粉饰）**：导入 JSON 与云同步合并是"整条记录替换"，**无技术防线** —— 逐字段拦要动同步引擎与导入管线，属另一轮决策。
