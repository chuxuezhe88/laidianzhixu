# 测试与门禁

> 本文回答：测试分几层、新断言怎么写、门禁跑什么、红了怎么判。
> 代码结构见 [`architecture.md`](architecture.md)；发布见 [`release.md`](release.md)；变异专题见 [`变异套件体系.md`](变异套件体系.md)。

## 1 · 分层：三层 + 一层元测试

| 层 | 定义 | 坏了意味着 |
|---|---|---|
| **behavior** | 断言自己算条件（读 DOM / 运行时 / 文件系统） | 行为变了 |
| **contract** | 跨表一致性（gen-schema、声明↔分派、白名单↔默认值） | 结构不一致 |
| **shape** | 正则锁源码文本（`must / mustNot / mustInDs`） | 有人改了写法 |
| **mutation**（元层） | 故意注入缺陷，看断言咬不咬 | 断言失效 |

## 2 · 断言闸门（v106.1 起，「新增只写行为式」）

`tools/check-assertions.mjs --check`（门禁第 3 步）把**形态集合做成基线**，只许缩不许涨：

- 基线文件：`_qa/assertion-baseline.json`
  - `shape`：796 个形态断言名（`must/mustNot/mustInDs/mustNotInDs`）
  - `sourceyOk`：250 条「`ok(...)` 里对产物做 `.test(s) / s.match( / exec(s) / s.indexOf( / schemaBlock(`」的源码耦合断言
- 规则：
  - 新增形态断言 → **红**
  - 新增源码耦合 ok → **红**
  - 纯行为式 `ok('名', 条件)` → 放行，无需登记
  - `_qa/tiers.json` 必须与当前形态集合一致
  - 基线里不许留已删除的名字（跑 `--update` 收紧）
- 例外：确需新增形态断言，`node tools/check-assertions.mjs --update --allow-growth`，评审里写理由。
- 自测：`test/assertion-guard.test.mjs`（5 条，防闸门自己退化成永远绿）。

### 2.1 现状配比（实测）

```bash
node tools/classify-assertions.mjs --show
```

- 断言调用点 **1486**（v120）
- 形态类 **789 名 / 790 个调用点**；行为类 **640**
- `_qa/tiers.json`：**1430 / 789**

> 数字只允许三种写法：给命令 / 标日期快照 / 结构性描述。过期即删，不许两个矛盾数并存。

## 3 · 断言裁决树

写一条断言前依次问：

1. 它防的是"有人误改结构"吗？→ 改成**关系式**：`SET_TABS` 声明 ↔ 分派分支、`SET_KEYS` ↔ `emptyData` 默认值、导航项数 ↔ 标签数。
2. 它锁的是**对外契约**（数据键、公共函数签名、命令/文件名）吗？→ 允许 shape。
3. 它锁的是"**今天的写法**"（相邻顺序、字面量计数、函数体排版）吗？→ **禁止**，改行为或关系断言。

**判据**：功能正确、仅代码重排就红的断言，锁的是形状。

**教训**：新增一个设置分组曾被迫改 6 个文件 7 处字面量；v96.1 改成结构派生后同类改动零测试改动。

## 4 · QA_TIER 纪律

- `QA_TIER=behavior node _qa/data.js` 只用于**重构窗口本地快跑**（跳过形态类）。
- 提交与 CI 一律 `QA_TIER=all`；否则等于偷偷放宽门禁。

## 5 · 新行为必须有纯函数

- 范式：把"决策"从"副作用"里拆出 —— `fcNextOnReach(mode,cfg) → {commit,next,run}`，`fcTick` 只执行。
- 单测注入导出，不碰 DOM：

  ```js
  const A = loadApp(['fcCfg', 'fcFresh', 'fcNextOnReach']);
  ```

  跨 vm 上下文的对象原型不同，断言一律**逐字段**（`deepEqual` 会误报）。
- 证据：v96 的自动衔接只有正则守卫；v96.1 补 9 条单测后当场抓到 `Number(undefined) → NaN → 0` 的静默关闭。
- **反向约束**：不得为测试在生产代码加 API；需要测试入口时给函数加**可选参数**，而不是全局开关。

## 6 · 变异锚点纪律

- 锚点从结构**派生**（如 `fnBody('dueTaskHTML')` 取片段），不复制整行字面量；源码重排后锚点自动跟随。
- 区分两类失败：**锚点漂移**（`from` 找不到）≠ **变异存活**（断言没咬住）。前者改锚点，后者加断言。
- 退役只许缩小：`_qa/mut_audit.js` 的 LEGACY 表只删不增；新断链必须写 A（锚点漂移）/ B（探针依赖已删）/ C（特性整体删除）原因。

## 7 · 门禁步骤（48 fast + 2 full）

| 步骤 | 守护对象 | 预算 |
|---|---|---|
| `tools/build.mjs --check` | 四份制品逐字节一致（先跑：防止门禁在测旧产物） | 30 s |
| `_qa/data.js` | 静态断言 **1509** 条 | 180 s |
| `tools/check-assertions.mjs --check` | 新增断言只写行为式（形态集合 796 名基线，只许缩） | — |
| `tools/gen-schema.mjs` | 23 数据集 × 10 登记表 | — |
| `tools/check-src.mjs` | 片单完整性 10 项（重复/缺失/孤儿/编号/语法/标签/CSS/函数唯一性/死函数） | — |
| `tools/check-native.mjs` | 原生契约 10 项（快照生产者 ↔ Android/Harmony 注册表 ↔ 卡片源文件；已删模块零残留） | — |
| `node --test 'test/*.test.mjs'` | 纯函数 **37** 条 + 断言闸门自测 5 条 | — |
| `p3_actions.js` | 每个 `data-act` 有处理器 | 120 s |
| `p3_a11y.js` | 导航语义 / 键盘可达 | 240 s |
| `run.js` | 全站遍历无空白 / 无脏值 | 600 s |
| `mobile_matrix.js` | 手机端矩阵与文档一致 | — |
| `csp_smoke.js` | CSP 放行内联脚本与 IPC | 240 s |
| `port9.js` | 云同步 mock 回归：合并四型 / 推拉 CAS / 冲突三选一 + 撤销 / 降级 / 文件环境 | 240 s |
| `p1_rerender.js` | 局部重绘不变形 | 240 s |
| `p2_data_size.js` | 2 万条数据压测 | 300 s |
| `p0_guard / p0_host / p0_coldstart / p0_errors / p0_silentcatch` | 加载守卫 / 宿主模式 / 冷启动 / 导入诊断 / 空 catch | 300 s 级 |
| `v90_cols / v91_groupbar / v96_focus` | 字段配置 / 分组栏 / 番茄钟可配 | 180 s 级 |
| `v106_migrate.js` | 数据结构迁移：v1→v2、幂等、迁移留档、诊断可见 | 240 s |
| `v107_update.js` | 更新检查：版本比较 / 24h 节流 / 未配置 / 发现新版 / 已最新 / 网络失败 | 240 s |
| `v108_habits.js` | 习惯：打卡卡片墙 / 打卡视图迁入 / 档位与作息字段清除 / 深链别名 | 240 s |
| `v109_action.js` | 行动：弹窗字段顺序 / 角色素质改名 / 表格默认列 / 倒计时 | 240 s |
| `v111_freq.js` | 习惯频率：7 种频率 / 条件字段 / 到期判定 / 每周配额 / 矩阵与今日列 | 300 s |
| `v113_types.js` | 类型池集中管理：三池同屏 / 工具栏入口移除 / 增删与共享生效 | 240 s |
| `v114_sysfield.js` | 系统字段：关联月报归组 / 旧列配置摘除 / 系统字段排最后 | 240 s |
| `v115_habit_tick.js` | 习惯清单：清单视图 / 月历统计弹窗 / 月历补打卡 | 300 s |
| `mut35 / mut35_dyn / mut11 / mut30_dyn` | 变异抽样（`mut24` 随作息退役） | 600–900 s |
| **（--full）** `_runall.js core` | **16 套件**行为回归（port9 云同步在内；habit_p1 随档位退役） | 3600 s |
| **（--full）** `mut_audit --strict` | 全部变异自证 | 3600 s |

> `_runall.js core` 现为 **16 套件**（v106.3 加回 port9、v108 退役 habit_p1）；`mut_audit --strict` 本机实测约 8–27 分钟（视缓存），`--full` 整体按 25–30 分钟排。

## 8 · 提交前检查清单

- [ ] `gen-schema` 绿，`build --check` 一致
- [ ] 新增断言是行为式（闸门没红）；没有把今天的写法写进字面量
- [ ] 新行为有纯函数 + 单测
- [ ] 没有同名函数重复定义；没有测试专用 API 进生产代码
- [ ] 页数/视图数/键数等计数用结构派生

**发版前**：`gate` 32/32 与 `--full` 2/2 都绿；版本号两处同改；装机冒烟 + 签名 Valid；文档同步。
