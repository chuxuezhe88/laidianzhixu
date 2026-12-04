# v132 规格：捕获 + 今日执行台

> 状态：spec 已记录，待实现  
> 版本：v132  
> 数据版本：仍为 7  
> 原则：不新增顶层页面，不新增数据集，不升 schema

## 1. Goal

把现有首页从“今天有什么”的汇总层，升级为“捕获 → 现在做 → 今日时间线 → 日终收尾”的执行层；低置信度输入进入复用 `note` 数据集的收集箱。

## 2. Scope

### 包含

- 纯函数 `parseCapture(text, today)`：把一条捕获文本解析成结构化结果
- 低置信度结果进入收集箱；收集箱复用 `note.kind='收集箱'`
- 首页增加“现在做 / 今日时间线 / 日终收尾”
- 首页增加收集箱列表，可转任务 / 选题 / 笔记
- 在现有首页壳上改造，不新增顶层页面
- 解析器、收集箱转换、首页聚合的测试与 UAT

### 不包含

- v133 回收站、系统提醒、重复任务
- v135 AI 模型接入、内容编辑器、PWA
- 任何后端或自动上传
- 新数据集、新顶层页面、schema v8

## 3. Acceptance criteria

### 3.1 `parseCapture` 契约

```js
parseCapture(input, today) // today: 'YYYY-MM-DD'
```

返回：

```js
{
  kind: 'task' | 'action' | 'note',
  inbox: boolean,
  title: string,
  body: string,
  due: string,      // 'YYYY-MM-DD' 或 ''
  priority: string, // '' 或 PRIO_OPTS 之一
  tags: string[],
  confidence: number, // 0..1
  raw: string
}
```

空字符串、非字符串、纯空白 → `null`。

### 3.2 解析规则（第一版）

- 显式前缀：`任务：` / `行动：` / `笔记：` 优先
- 相对日期：今天 / 明天 / 后天（`今天` 以外只落到日期，不存具体时间）
- 绝对日期：`YYYY-MM-DD`
- 标签：`#标签`，去重，保留顺序
- 优先级：`!重要且紧急` / `!重要不紧急` / `!不重要紧急` / `!不重要不紧急` 精确映射到 `PRIO_OPTS`
- 行动词：现在 / 马上 / 立刻 → `kind='action'`，due 默认今天
- 记录词：记一下 / 记录 / 备忘 → `kind='note'`
- 其余无法稳定判断 → `kind='note'`，`inbox=true`
- `confidence >= 0.6` 且不是低置信度兜底 → `inbox=false`
- `confidence < 0.6` → `inbox=true`

### 3.3 验收样例

固定 `today='2026-12-04'`：

| 输入 | 期望 |
|---|---|
| `明天下午3点 写周报 #工作 #周报 !重要且紧急` | task；due `2026-12-05`；tags `['工作','周报']`；priority `Ⅰ 重要且紧急`；title `写周报` |
| `现在 对接 auth 接口` | action；due `2026-12-04`；title `对接 auth 接口` |
| `记一下：想读《深度工作》` | note；inbox false；title `想读《深度工作》` |
| `随便写点` | note；inbox true；confidence `<0.6` |
| `   ` | `null` |

### 3.4 纯函数要求

- 不修改 `input`、`today` 或全局状态
- 同一输入、同一 today 输出稳定
- 不读写 localStorage、网络、DOM

## 4. Failure modes

- 空输入/纯空白：返回 `null`，不创建记录
- 非字符串：返回 `null`
- 日期无效：不猜测，`due=''`，降低 confidence
- 同时出现冲突前缀/多个日期：不静默选一个；降级为 inbox 或降低 confidence
- 标签重复：去重，不重复写入
- 解析结果标题为空：降级 inbox，保留 `raw`
- 解析器异常：不得修改现有数据；调用方必须捕获并提示
- 低置信度：绝不自动创建任务/行动

## 5. Priorities

- 可预测性 > 自然语言覆盖面
- 低置信度进收集箱 > 猜测后创建错误记录
- 复用现有 `note` 数据集 > 新增数据集
- 现有首页稳定 > 重做首页
- 先纯函数测试，再接 UI

## 6. Non-goals

- 不实现 AI/LLM 解析
- 不做提醒、重复任务、回收站
- 不新增时间字段、schema 升版或新数据集
- 不重做移动端首页壳
- 不删除现有首页五视图
- 不在解析器里写 DOM/存储/网络逻辑
