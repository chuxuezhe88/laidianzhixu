# 架构与变更规程

> 本文回答：这份单文件应用是怎么装配的、数据模型长什么样、改一种东西要按什么步骤做。
> 测试与门禁见 [`testing.md`](testing.md)；发布见 [`release.md`](release.md)。

## 1 · 三条工艺契约

### 1.1 产物可复现

- `node tools/build.mjs` 按 `src/manifest.json` 的 **92 条纯拼接**成一份 HTML → 根 `工作生活台.html` + 三端壳内副本 → 四份**逐字节相同** → `SHA256SUMS` → 产物第 2 行注入 `BUILT-STAMP … sha256=`。
- `node tools/build.mjs --check` 校验四份一致 + 指纹核对。**指纹不符 = 重建，永不手改产物。**
- 铁律：源码改动一律用编辑器；批量改动写 `tools/*.mjs` 用 node `fs` 读写 UTF-8。用 shell 直接重写 UTF-8 源码会静默乱码（本机 pwsh 上已发生两次）。

### 1.2 单源 + 登记表

- **23 个数据集 × 10 张登记表**（`SCHEMA / STRUCT / TITLE / TITLEFN / SECT2 / DATE_F / SYNC_TYPES / SYNC_DSMAP / MOBILE_WRITE / BACKLINKS / ROLLUPS` 经 `tools/gen-schema.mjs` 对账）。
- 新增/删除数据集必须一次过完所有登记表；只改一张，`gen-schema` 立刻红并指出具体键。
- 删模块的实测价值（v94）：涉及 14 类接线面，靠孤儿报错逐条收敛，不需要人肉通读全部源码。

### 1.3 门禁即事实

- 快速门禁 `node tools/gate.mjs`：**51 步**、约 2–4 分钟，第 1 步是制品指纹。
- 发版前 `--full`：加 16 套行为回归 + 变异总审计。
- "本地看着没问题"不是证据；发版必须装机 + CDP 冒烟（见 `release.md`）。

### 1.4 反例档案：文件名撒谎（v94）

删记账模块时，三个"看起来是记账专用"的文件藏着全站公共件：

| 文件 | 藏在里面的公共件 | 若按文件名直删的后果 |
|---|---|---|
| `src/app/25-acctBalance.js`（v96.5 已改名 `25-backlinks.js`） | `BACKLINKS` 全站反链表、`childrenOf/levelStats/endingProgress/streakOf/checkinHabit` | 全站反链与打卡核心失效 |
| `src/app/58-billNewHTML.js`（已改名 `58-renderModal.js`） | `renderModal / openModal / closeModal` | 所有弹窗打不开 |
| `src/app/71-billFieldVal.js`（已改名 `71-roField.js`） | `roFieldHTML`（手机端只读渲染） | 窄屏只读页渲染异常 |

**结论**：删除按**符号** grep 判定，不按**文件名**判定（见 §4.2）。

---

## 2 · 代码结构

### 2.1 片单是唯一装配清单

- `src/manifest.json` 共 **92 条**，顺序即装配顺序；纯拼接、无转译、无压缩。
- 全部源码在**同一个 IIFE** 内：函数声明提升，跨片调用合法 —— 片只提供文件边界，**不提供封装**。
- 改片单后：`build.mjs` 对缺失条目直接报错；`check-src` / `gen-schema` / `gate` 必须绿。

### 2.2 命名 = 职责

文件名必须能预测内容。一行判定：

```bash
grep -c '^function ' src/app/NN-*.js
```

函数数量/名字与文件名语义明显不符 → 拆分或改名（v94/v96.5 各修过一批）。

### 2.3 全局命名空间三条禁令

1. **同名函数不得两处定义** —— 后者静默覆盖前者，没有任何报错。
2. **跨片隐式依赖必须写注释**：`// 依赖 NN-xxx.js 的 foo()`。
3. **生产代码不得出现测试专用 API** —— 测试通过 `tools/lib/appvm.mjs` 注入导出名。

### 2.4 机器检查

`tools/check-src.mjs`（门禁第 5 步，毫秒级）：片单可解析 / 条目存在 / 无重复 / 无孤儿 / 数字前缀严格递增 /
app 片拼接后语法合法 / 外壳标签配平 / CSS 花括号配平 / **顶层函数全仓唯一** / **无死函数**，
并生成 `_qa/out/slice-index.json`（函数 → 所在片）。

`tools/check-native.mjs`：JS 快照生产者 ↔ Android/Harmony 注册表 ↔ 卡片源文件对账，已删模块零残留（v105 起）。

---

## 3 · 数据模型

### 3.1 结构

- 单一文档：`data = { version, settings, dev{…}, media{…}, … }`；数据集按 `STRUCT.lists / STRUCT.groups` 声明。
- 每条记录带 `updatedAt` / `deletedAt`（墓碑），同步的"谁更新"与删除语义都依赖它。
- `normalize(o)` 是**白名单重建**：未声明的键丢弃、缺省键补默认。它是本地库 / 导入 / 云拉取 / 快照恢复的唯一收口。

### 3.2 数据迁移（v106 起）

- `DATA_VERSION`（当前 **2**）+ `MIGRATIONS`（`src/app/40-DATA_MIGRATE.js`），由 `normalize` **第一行**的 `migrateDoc` 在白名单重建之前执行。
- 纪律：
  - 只做「改名 / 搬位置 / 补默认值」；**删除整个数据集**交给 normalize 白名单，
    但**删除记录级字段必须写迁移**：normalize 只重建容器，不剥未知记录键（v108 实证：只删 SCHEMA 字段，旧 JSON 里的键会一直留着）。
  - 每条迁移必须**幂等**（目标字段已存在就跳过）。
  - 能解析就搬、解析不了只计数；原文由迁移快照 `wb.data.pre-migrate` 留档（≤2 MB）。
  - 版本只增不减：`version > DATA_VERSION` 原样保留、不改写。
  - 迁移后 boot 立即 `doSave()`（不等防抖），否则磁盘 version 停在旧值、每次启动重复迁移。
  - 必须配 fixtures（参考 `_qa/v106_migrate.js`）：典型旧形态 + 边界 + 幂等 + 留档 + 诊断可见。
  - 迁移失败：原样返回（不写版本、不落盘），错误进 `pushErr('migrate.*')`。

---

## 4 · 变更作业规程

统一收尾：`gen-schema` 绿 → `build --check` 一致 → `gate --full` 绿 → 装机 + tag。

### 4.1 A · 新增功能

1. 数据/字段：走 §4.5。
2. 视图/页面：页数与视图数类断言必须**结构派生**，禁止写死新数字。
3. 新行为：抽纯函数 + 单测；纯 UI 也要有 DOM 级断言。
4. 设置项：走 §4.6。
5. 新断言只能写行为式（`docs/testing.md` §2 的闸门会拦）。

**退回条件**：新行为只有 shape 断言；或页/视图计数被写成字面量。

### 4.2 B · 删除模块

1. **备份**：数据目录与相关产物路径写进提交信息。
2. **列符号清单**：`grep -n '<符号>' src/ _qa/ tools/ docs/ native/` —— 按符号，不按文件名。
3. **判真实依赖**：逐文件读，区分"模块专用"与"顺带定义在此的公共件"（§1.4）。
4. **删除顺序**：页面/视图 → 数据集 → 登记表 → 交互分支 → CSS → 专用片 → 片单。
5. **收敛断言**：删专用用例；其余"收尾锚"按新文本重写，不许留旧数字。
6. **清零判定**：`grep` 零命中（注释中可保留"已删除"说明）。
7. **退役套件**：专用行为套件从 `_qa/_runall.js` 的 `CORE` 移除，并写原因。
8. **原生壳同步**：Manifest 的 `*WidgetProvider` 注册、`res/layout|xml`、`strings.xml`、鸿蒙 `form_config.json` 与卡片页、`WidgetSnapshot.*` 消费字段；`check-native` 会对账。漏一处 = 桌面能加、永远空（v105 教训）。

**退回条件**：任一步之后 `gen-schema` 或 `_qa/data.js` 有未解释的红。
**反模式**：用括号配平的正则 codemod 一次删多段（v93 吃穿过字符串里的花括号）。

### 4.3 C · 重命名

`git mv` → 改 `manifest` → 全仓 grep 旧名（含 `_qa/`、`tools/`、`docs/`）→ 修断言与变异锚点 → gate。

### 4.4 D · 纯重构

- 本地快跑：`QA_TIER=behavior node _qa/data.js`（跳过形态类）。
- 完成判定必须跑默认 `QA_TIER=all`；形态类红要逐条判"契约变了"还是"只是写法变了"。
- **铁律**：`QA_TIER=behavior` 不进提交与 CI。

### 4.5 E · 数据模型变更

`SCHEMA` → 全部登记表 → `gen-schema` → 断言 → 迁移（§3.2）。

- **删除**字段/数据集：交给 normalize 白名单，不写迁移。
- **改名 / 搬位置 / 值形态变化**：必须写进 `MIGRATIONS`（§3.2）。

### 4.6 F · 设置项变更

- **四处同改**：`emptyData` 默认值、`SET_KEYS`、`setSetting`（数值化 / 非法值不写入）、设置页控件。
- **读取方必须"缺键 = 默认"**：

  ```js
  function sw(v,d){ return (v==null||v==='') ? d : (Number(v) ? 1 : 0); }
  ```

  禁止 `Number(v) ? 1 : 0` —— `Number(undefined)` 是 `NaN`，老数据升级后开关会静默变关（v96.1 单测抓到过）。
- **页面内快捷控件可以加，但必须写同一个 settings 键**，不允许另存一份状态。
- 断言用结构派生，不写死键数与页签数。
