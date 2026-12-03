# 新增模块登记契约

> 性质：**专题文档**，是 **`docs/architecture.md`** §2（片单契约）与 §4.1（新增功能 DoD）、§4.5（数据模型变更）的展开；
> 与 `architecture.md` 冲突时以主题文档为准。
> 适用：给《来点秩序》加一个新的数据集（模块）。
> 目标文件：`工作生活台.html`（单文件、纯 ES5、无构建）
> 配套守卫：`_qa/module_guard.js`

---

## 为什么要有这份文档

加一个数据集，要在 **10 个地方**同时登记。漏任何一处都**不报错**，只表现为「页面上少一块」或「显示一串 id」——而且往往要等用户用到才发现。

现有 29 个数据集、20 个页面，靠人记已经不可靠。所以规则是：

```
新增数据集 → 必须往 _qa/module_guard.js 的 EXPECT 表加一行 → 否则断言红
```

守卫不猜"应该有什么"，它只核对**表与代码是否一致**。表是唯一需要人维护的地方。

> **最近一次登记示例（v84 · 年报）**：`yearly` 的数据集登记落在 8 处 ——
> `SCHEMA.yearly` / `STRUCT.groups.report` / `TITLE.yearly` / `SECT2.yearly` /
> `SYNC_TYPES['report/yearly']` / `SYNC_DSMAP['report/yearly']` / `setOverHTML` 概览行 /
> `_qa/module_guard.js` 的 EXPECT 行。另加一条**反向**约束：`year` 是 `'YYYY'` 文本，
> **不进 `DATE_F`**（与 week/month 同理，进了会让 `parseDay()` 拿到非法串并误判逾期）。

---

## 登记清单（按执行顺序）

| # | 位置 | 改什么 | 漏了会怎样 |
|---|---|---|---|
| 1 | `STRUCT.groups` | 把新数据集挂进某个组（新组则在 `}` 前加一行） | `normalize` 白名单会**整组静默丢弃** |
| 2 | `SCHEMA` | 一条 `ds:{label, list:function(){return data.<组>.<键>}, fields:function(){return[...]}}` | 列表与详情全空 |
| 3 | `DATE_F` | 主日期字段 | 不排序、不进日历、不判逾期 |
| 4 | `SECT2` | 编辑器第二节标题 | 详情面板第二节无标题 |
| 5 | `TITLE` / `TITLEFN` | 记录标题取值 | 标题显示「未命名」 |
| 6 | `LABELERS` | 关联字段的显示名解析 | 表格/反链显示原始 id（如 `acc_9f2`） |
| 7 | `BACKLINKS` | 在**父**表登记边（`fk` / `ids` / `match`） | 详情页没有「关联」段 |
| 8 | `ROLLUPS` | 需要派生统计时 | 详情缺统计块 |
| 9 | `PAGES` | 页面 + 视图（含 `ds`、`newDef`） | 有数据但没有入口 |
| 10 | `GROUPS`（侧栏） | 页面所属分组 | 页面不出现在侧栏 |
| 11 | `VFILTER_EXTRA` | 额外筛选维度 | 筛选条只剩通用三维 |
| 12 | `QUICKADD_SKIP` | 速建会产出脏数据的 ds 跳过 | 速建生成无金额/无名称的空记录 |
| 13 | `MOBILE_WRITE` / `MOBILE_CREATE` | 手机可写范围 | 手机端整块只读（**这可能是你想要的**，但必须显式决定） |
| 14 | `SYNC_TYPES` / `SYNC_DSMAP` | 云同步分型与命名 | 同步**静默跳过**该数据集 |
| 15 | `setOverHTML` | 设置页概览行 | 设置页概览少一行 |
| 16 | `_qa` 基线 | 页数（`data.js` 587/589/853）、数据集数与视图数（`coll.js` 29/133） | 静态断言红 |

**`normalize` 不用手写**：它由 `STRUCT` 派生，这也是为什么第 1 步最关键。

---

## 三条铁律

**① 只加不改。**
已有字段的键名与类型不许动。要改就走 `normalize` 里的**幂等迁移**（参考 `normSelectFields` / `normPrioFields`），因为用户已经有真实数据了。

**② 必填外键必须有兜底。**
任何 `required` 的关联字段，当候选表为空时，要么像 `billEnsureBase()` 那样自动补最小结构，要么允许留空。
**不允许出现「模块存在但无法录入」的状态**——2026-11-11 的 0 账户死锁就是这么来的。

**③ 不新增 localStorage 键。**
优先挂进已有的 `wb_xiren_vcfg_v1`（视图配置）。新增键会让「导出/导入」与「云同步」各多一条要维护的路径。

---

## 样板：`entry`（v73 记账）

不确定怎么接的时候，照 `entry` 抄一遍——它是最新、最完整的一次接入，覆盖了上面全部 16 个点。

---

## 守卫怎么用

```bash
node _qa/module_guard.js            # 断言，失败退出码 1
node _qa/module_guard.js --report   # 打印当前每个数据集的真实登记情况
```

`EXPECT` 表一行长这样：

```js
entry: { page: 'view', mobile: 'w', title: false, labeler: true }
```

| 字段 | 含义 |
|---|---|
| `page` | `'view'` 必须有视图；`'none'` 刻意没有（**必须写 `why` 理由**） |
| `mobile` | `'w'` 手机可写（必须在 `MOBILE_*` 里）；`'ro'` 手机只读（**不得**出现在 `MOBILE_*`） |
| `title` | 需要 `TITLE` 或 `TITLEFN` 条目 |
| `labeler` | 需要 `LABELERS` 条目 |

两种红灯最常见：

- `[xxx] 已在 EXPECT 表登记` 失败 → 加了数据集没加表行
- `[xxx] 标记为无视图，但代码里出现了视图` → 加了视图忘了改表（或反之）

---

## 与测试的关系

`module_guard.js` 是**静态**守卫，只能保证「登记齐了」，不能保证「字段对不对」。
字段级的行为仍由 `_qa/data.js`（1781 条）与各 `port*` 套件负责。两者都要绿。
