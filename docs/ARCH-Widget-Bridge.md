# 桌面小组件快照协议（页面侧）

> ⚠️ **v105 变更**：记账 / 作息 / 倒数纪念日 三张卡随对应模块删除（v94 / v97 / v100），外壳只剩「今日」一张。
> 下文凡称「四张卡 / 四卡」处均为历史描述，实际注册以 `AndroidManifest.xml` 与 `form_config.json` 为准，
> 由 `tools/check-native.mjs` 对账（快照生产者键 ↔ 原生注册表 ↔ 卡片源文件）。

| 项 | 内容 |
|---|---|
| 应用 | 《工作生活台》 |
| 范围 | **仅页面侧**：纯函数 + 快照组装 + 单向推送通道 + 契约。原生壳按本文实现，不再改页面 |
| 适用端 | 鸿蒙服务卡片（窗口小工具）/ Android 桌面小组件 |
| 首版卡片 | 记账-极简 / 今日 / 作息 / 倒计时 |
| 协议版本 | `v: 1` |
| 编写日期 | 2026-11-04 |

---

## 一、为什么必须由页面推

桌面卡片由**原生**渲染，运行在 Launcher 进程里，读不到 WebView 的运行时数据；而 WebView 在 App 未打开时根本不存在。

所以链路只能是单向的：

```
页面(算好快照)  →  WBWidget.publish(json)  →  原生壳(落盘 + 刷卡片)
```

**纯网页 / PWA 做不到这件事**：iOS 与 Android 都没有给 Web 的「带数据桌面小组件」API。PWA 的「添加到主屏幕」只是一个图标。

---

## 二、契约（唯一真相）

```
对象名：WBWidget
方法：  publish(json: String) -> void
语义：  收下整包快照，异步落盘并触发卡片刷新；不得向 JS 抛异常
```

**只传一个字符串**，不传对象。原因：Android `@JavascriptInterface` 的方法参数只能映射基本类型与 `String`；鸿蒙 `javaScriptProxy` 虽支持对象，但深拷贝规则与 Android 不一致。字符串是两端唯一共同的地基——页面 `JSON.stringify` 一次，原生各自 `JSON.parse` 一次。

### 2.1 页面侧的兼容壳

页面按 `WBWidget` → `AndroidWidget` → `HarmonyWidget` 的顺序找宿主（命中条件：对象存在且 `publish` 是函数）。全都不在 → 静默 no-op。

理由：两端壳是不同时间写的。若某端把注入名写成 `AndroidWidget`，页面只认死一个名字，表现是「小组件永远不更新，而且没有任何报错」——最难排查的一类故障。

**页面绝不写 `window.WBWidget`**：一旦赋值，就会把原生注入的对象覆盖成普通对象，桥当场变哑巴。

### 2.2 推送时机（四个挂点，缺一有场景看不到更新）

| # | 时机 | 覆盖场景 |
|---|---|---|
| 1 | 每次 `doSave()` | 数据一改就推 |
| 2 | 冷启动 `boot()` 首帧 | 打开 App 立即对齐 |
| 3 | `visibilitychange → hidden` | 切到桌面 / 切走 App（移动端比 beforeunload 可靠） |
| 4 | `beforeunload` | 唯一绕过 doSave 的落盘口 —— 最后 500ms 的改动只在这里 |

推送**同步返回、不进保存的 Promise 链、不写 store、不触发保存**。否则会出现两种真机故障：宿主卡顿导致顶栏永远停在「保存中」；或形成「保存→推送→保存」的自激循环（发热、掉电）。

---

## 三、信封

```json
{"v":1,"generatedAt":1762341127000,"date":"2026-11-04","time":"14:32",
 "billing":{...},"today":{...},"routine":{...},"countdown":{...}}
```

| 字段 | 类型 | 说明 | 缺失时 |
|---|---|---|---|
| `v` | 整数 | 协议版本 | 恒存在 |
| `generatedAt` | 整数 | Unix 毫秒（页面时钟） | 恒存在 |
| `date` | 字符串 | `YYYY-MM-DD`，**页面视角的今天** | 恒存在 |
| `time` | 字符串 | `HH:MM`，页面视角的现在 | 恒存在 |
| 四张卡 | 对象 / null | 见下 | 单卡算炸 → 该卡 `null`，其余三卡正常 |

**单位铁律**：金额一律**整数分**（`1768` = 17.68 元），日期 `YYYY-MM-DD`，时间 `HH:MM`。**不传任何格式化字符串**——千分位与小数点一旦越过桥就再也无法可靠反解，而「这是元还是分」的歧义会直接造成 100 倍错误。

---

## 四、四张卡的字段

### 4.1 `billing`（记账-极简）

| 字段 | 类型 | 单位 | 缺失 |
|---|---|---|---|
| `month` | 字符串 | `YYYY-MM` | 恒存在（**取 date 的月份，不是用户翻到的月份**） |
| `monthOut` / `monthIn` | 整数 | 分 | 无记录 → `0` |
| `todayOut` / `todayIn` | 整数 | 分 | `0` |
| `balance` | 整数 | 分（可负） | 无账户 → `0` |
| `accounts` | 整数 | 个 | `0` |
| `topAcct` | 对象 / null | `{name,tail,balance}` | 无账户 → `null` |

口径：`monthOut/monthIn` = 当月全部流水按方向求和，**转账不计**；`balance` = 全部账户余额之和（跨全部账本、跨全部月份、墓碑不计）。

### 4.2 `today`（今日）

| 字段 | 类型 | 说明 |
|---|---|---|
| `actions` | 整数 | 未关闭、未暂停、父任务未完成的行动数 |
| `habitsDone` / `habitsTotal` | 整数 | 今日已打卡 / 全部习惯 |
| `tasksDone` / `tasksTotal` | 整数 | 今日到期（含已逾期）的完成数 / 总数 |
| `due3` | 整数 | 未来 3 天内到期（含已逾期）的条数 |

### 4.3 `routine`（作息）

| 字段 | 类型 | 说明 |
|---|---|---|
| `state` | 枚举 | `running` / `upcoming` / `done` / `none` |
| `current` | 对象 / null | 进行中的时段 |
| `next` | 对象 / null | 下一个时段（可能是明天） |

`current` 与 `next` 同构：`title`（≤24 字符）、`start`、`end`、`date`、`plan`、`habit`、`checked`；`next` 额外有 `inMin`（还有多少分钟）。

| state | 含义 |
|---|---|
| `running` | `current` 非空 |
| `upcoming` | 今天还有后续时段 |
| `done` | 今天的时段都过了，`next` 指向明天 |
| `none` | 今天没有适用的作息表/时段 |

「进行中」的判定与页面一致：**起止都填了**且 `start <= now < end`；空时间不参与，否则没填时间的时段会全天显示「进行中」。

### 4.4 `countdown`（倒计时）

| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | 字符串 | ≤24 字符 |
| `diff` | 整数 | 推送时刻算好的天数（可负） |
| `nextDate` | 字符串 | **已折叠好的绝对日期** |
| `repeat` | 枚举 | `每年` / `不重复` |
| `after` | 字符串 / null | 「再下一次」的绝对日期；不重复 → null |
| `originDate` | 字符串 | 原始记录日期 |

---

## 五、倒计时跨零点（本协议最关键的一条）

App 可能几天不开，卡片却每天都在桌面上。所以**页面把折叠规则算完**，只给原生两个日期。

页面侧：

```
t       = cdTargetOf(rec, today)          // 每年的折算、2/29 平年退 2/28 都在这里完成
nextDate = t.date
after    = repeat === '每年' ? cdTargetOf(rec, nextDate + 1 天).date : null
```

原生侧只允许：

```
d = daysBetween(本机今天, nextDate)        // 纯 Y/M/D 相减，禁用时区与夏令时
if (d < 0 && after != null) { nextDate = after; d = daysBetween(本机今天, after) }
if (d < 0) → 显示"已过期 · 打开 App 刷新"（不再递减）
```

**三条禁令**：

1. 原生不得保存「几月几日 + 每年」这类规则；
2. 原生不得做「+1 年」之类的日期推算 —— 那是重踩 2/29 溢出的唯一入口（`new Date(2026,1,29)` 会变成 3 月 1 日）；
3. 原生只允许翻一跳（`nextDate → after`）。连续两次过期 = 快照过期，按第六节降级。

`daysBetween` 建议实现：两个 `YYYY-MM-DD` 各自按 `Date.UTC(y, m-1, d)` 取毫秒再除 86400000 取整。

---

## 六、过期与降级

| 原生看到 | 处置 |
|---|---|
| `v` 大于本机支持的版本 | 整包忽略，保留上一次成功的快照 |
| `v` 小于当前 | 按 `v=1` 处理（加字段不改 `v`） |
| JSON 解析失败 / 必填缺失 | 整包忽略，保留上一次 |
| `date` === 本机今天 | 全量正常 |
| `date` ≠ 本机今天 | `routine.current` 置空、`running` 按 `upcoming` 渲染；金额加「截至 X」角标；倒计时按第五节重算 |
| 距 `date` 超过 7 天 | 四卡统一显示「数据已过期 · 打开 App 刷新」 |
| `generatedAt` 超前于本机时钟 | 不阻断，只把「多久以前」钳到 0 |

---

## 七、体积

| 指标 | 值 |
|---|---|
| 典型体积 | ≈ 1.2–1.5 KB |
| 软上限 | 2 KB |
| 硬上限（原生可拒收） | 8 KB |

控制手段：**不含任何数组**（只有 `topAcct` 与 `current/next` 三个单对象）、所有字符串截断 24 字符。

理由：一次推送要走 `JS → IPC 拷贝 → 原生 → 落盘 → 刷新卡片` 全链，而 `doSave` 由 500ms 防抖驱动。体积从 1.5 KB 涨到 15 KB，等于把每次保存的尾延迟放大 10 倍，低端机上表现为输入卡顿；而卡片一屏只放得下十来个字段，多出来的字节没有消费者。

---

## 八、两端壳的接入签名

| 端 | 注入方式 | 实现要点 |
|---|---|---|
| Android | `webView.addJavascriptInterface(bridge, "WBWidget")` + `@JavascriptInterface public void publish(String json)` | 解析失败**不得抛**（Java 异常会变成 JS 异常）；落盘后 `AppWidgetManager.updateAppWidget` |
| 鸿蒙 | `Web({...}).javaScriptProxy({ object:{ publish }, name:'WBWidget', methodList:['publish'], controller })` | `publish` 内异步落盘、**同步返回**（不要 await，否则 JS 主线程被桥调用挂住）；落盘后 `formProvider.updateForm` |

落盘位置建议：Android `SharedPreferences`、鸿蒙 `preferences`。**不要**把快照写进页面的 localStorage —— 原生读不到 WebView 的存储，而且那会造出「第二真相源」。

---

## 九、已知限制

1. **只读**：卡片上不能记一笔、不能打卡。点击只能「打开 App 并跳到对应页」。
2. **数据新鲜度**：页面不开就不更新；跨零点只能靠第五节的两日期递减撑住，最多一跳。
3. **不持久化**：快照不入 `data`、不入 localStorage、不进导出与云同步 —— 它是纯派生投影。
4. **字符串截断**：名称类字段统一 24 字符，超出部分卡片上会丢。
5. **金额不带货币符号**：显示由原生决定（是否带 ¥ 属卡片设计，不属协议）。

---

## 十、测试覆盖（本轮已落地）

| 层 | 套件 | 条数 | 守什么 |
|---|---|---|---|
| 静态 | `_qa/data.js`（S1–S11） | 18 | 快照体内零 `rowsOf`/`ui.`、零乘除 100、零中文文案、零新增存储键、零 `window.*` 赋值、四个挂点在位 |
| 行为 | `_qa/v74.js` | 34 | 四卡齐备、金额整数分、翻月/搜索不影响、2/29 平年、作息三态、推送与去重、宿主缺失/抛错、单卡隔离、体积 |
| 变异 | `_qa/mut34.js` / `mut34_dyn.js` | 8 + 6 | 每条都能变红，且只打红对应那条 |

**未覆盖（必须真机）**：卡片布局与刷新延迟、Launcher 进程被杀后的恢复、两端 `publish` 的实际时延。

---

## 十一、v136.3 原生投影（更新）

> 本节更新第九节的「页面不开就不更新」限制；v136.3 起 Android 不再只有页面推送一条路。

- 页面推送仍是权威：`WBWidget.publish()` 成功后覆盖 `wb_widget.snapshot`。
- Android 额外维护 app-private 完整数据影子 `wb_data_shadow`（`data` + `savedAt` + `shadow_ok`）。
- `WidgetProjector` 从影子按 `widgetTodayStat()` 同口径计算今日卡片；`WidgetRefresh` 校验后写回 `wb_widget`，再刷卡片。
- 触发：`TIME_SET`、`TIMEZONE_CHANGED`、`DATE_CHANGED`、每日 00:00:05 零点闹钟、`BOOT_COMPLETED`、Widget `onUpdate`。
- 快照协议仍为 `v:1`，Envelope 不改。
- `shadow_ok`：页面保存先写影子，成功才推快照；影子写入失败时原生投影拒绝覆盖旧快照。
- 所有失败保留旧快照；`WidgetCard` 的「截至 M-D / 数据过期」降级不变。
- 业务口径以 `src/app/75-wstr.js` 的 `widgetTodayStat()` 为准（当前 actions 计数不额外套 `liveRows`；夹具 `test/fixtures/widget-today/comprehensive.json` 锁定）。
- 测试：JS `test/widget-today.test.mjs`、Kotlin `WidgetProjectorTest`（同一夹具）、JS/Kotlin 对照。
- 设计全文：`docs/v136.3-widget-refresh-design.md`。
