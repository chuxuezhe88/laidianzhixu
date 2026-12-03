# 工作生活台 · 鸿蒙外壳与今日服务卡片

> ⚠️ **v105 变更**：记账 / 作息 / 倒数纪念日 三张卡随对应模块删除（v94 / v97 / v100），外壳只剩「今日」一张。
> 下文凡称「四张卡 / 四卡」处均为历史描述，实际注册以 `AndroidManifest.xml` 与 `form_config.json` 为准，
> 由 `tools/check-native.mjs` 对账（快照生产者键 ↔ 原生注册表 ↔ 卡片源文件）。

| 项 | 内容 |
|---|---|
| 包名 | `com.xiren.worklife` |
| 应用名 | 工作生活台 |
| 模型 | Stage 模型，单 `entry` 模块 |
| SDK | `compatibleSdkVersion 5.0.0(12)` / `targetSdkVersion 5.0.0(12)` |
| 第三方库 | 无 |
| 协议来源 | `docs/ARCH-Widget-Bridge.md`（v1，唯一真相） |
| 壳的既定决策 | `docs/PRD-HarmonyOS.md` |

---

## 0. 开工前必须知道的三件事

**① 这份代码没有被编译过。**

写它的机器上没有 DevEco Studio、没有 HarmonyOS SDK、没有 hvigor，也没有鸿蒙真机。
所以下面所有 API 都是贴着官方文档写的，**但一次都没跑过**。第 4 节列出了我认为
最可能出错的地方——请不要把「能编译」当成已知事实。

**② 页面 HTML 不进仓库。**

`工作生活台.html` 是唯一真相，位于仓库根目录。构建时由脚本复制到
`entry/src/main/resources/rawfile/index.html`，两端永远是同一份文件，不存在「壳里那份忘了更新」。
`.gitignore` 已经把 `rawfile/index.html` 排除。

**③ `native/sync-page.sh` 在本仓库里还不存在。**

本次交付的写入范围被限定在 `native/harmony/` 内，所以我没有创建 `native/sync-page.sh`。
先用下面这条等价命令代替（第 2 节第 2 步）：

```sh
cd "$(git rev-parse --show-toplevel)"
cp "工作生活台.html" "native/harmony/entry/src/main/resources/rawfile/index.html"
```

需要的话让主理人补一个 `native/sync-page.sh`，内容就是把上面两行加个 set -e 和存在性检查。

### 已经**真正跑过**的部分（92 条断言）

虽然编译不了（没有 SDK），但 `WidgetSnapshot.ets` 与 `WidgetViewModel.ets` 是纯函数、不依赖任何鸿蒙 API，
我用 Node 的 type-stripping 把它们直接执行了一遍，92 条断言全过：

| 组 | 覆盖 |
|---|---|
| 日期 | 闰年 2/28→3/1 差 2 天、平年差 1 天、跨年、4 年含闰 1461 天、非法日期返回 0、`2026-02-30` / `2026-04-31` / 平年 `2026-02-29` 一律非法 |
| 信封 | `v=2` 拒收、`v=0` 按 1、`1.5` 与 `"1"` 拒收、缺 `generatedAt`/`date`/`time` 拒收、`time` 只要求非空、非 JSON 拒收 |
| 单卡 | `null` 照收、缺数字字段整包拒收、坏 `nextDate`/`after` 拒收、未知 `state` 降级 `none`、`running` 无 `current` 降级 `upcoming` |
| 新鲜度 | 0 / 1 / 7 / 8 天边界；`date` 在未来只判 `dated` |
| 倒计时 | 一跳、0 天「就是今天」、两次过期、`after` 也过期时不再递减、生效日期 = `after` |
| 卡片文案 | 卡片 `stale` 文案、`dated` 不带「今日支出」也不带 `inMin`、金额千分位与负号、分钟格式化 |
| 体积 | UTF-8 计数（中文 3 字节 / emoji 4 字节）、超 8KB 拒收 |

跑测试时抓到并修掉一个真 bug：`2026-02-30` 原本只校验了「`d <= 31`」就放行，
而 `Date.UTC(2026, 1, 30)` 会静默滚到 3 月 2 日 —— 算出一个「差 2 天」的正确答案。
这正是协议第五节点名要防的那类溢出。现在 `parseDateParts` 按月份实际天数校验（含闰年规则）。

**没有跑过的**：所有 `@kit.*` 调用（Web / 卡片 / preferences / window）、卡片 `.ets` 的布局能否编译（v105 只剩 TodayCard）、
`form_config.json` 是否被正确解析。这些只能上真机，见第 3、4 节。

---

## 1. 目录结构

```
native/harmony/
├── README-harmony.md               ← 本文件
├── .gitignore                      ← 排除构建产物、签名材料、rawfile/index.html
├── build-profile.json5             ← 工程级：SDK 版本、product、module 列表（签名留空）
├── hvigorfile.ts                   ← 工程级构建脚本入口
├── oh-package.json5                ← 工程级包描述（零依赖）
├── hvigor/hvigor-config.json5      ← hvigor 版本与执行配置（DevEco 首次打开会补全）
│
├── AppScope/
│   ├── app.json5                   ← bundleName / versionName / 应用图标与名称
│   └── resources/base/
│       ├── element/string.json     ← "app_name" = 工作生活台
│       └── media/app_icon.png      ← ⚠ 占位图，发布前必须换成真分层图标
│
└── entry/
    ├── build-profile.json5         ← 模块级：apiType=stageMode
    ├── hvigorfile.ts               ← hapTasks
    ├── oh-package.json5
    ├── obfuscation-rules.txt       ← 占位（release 混淆当前关闭）
    └── src/main/
        ├── module.json5            ← 1 个 UIAbility + 1 个 form 扩展
        ├── ets/
        │   ├── entryability/
        │   │   └── EntryAbility.ets         ← 启动、want 深链、深色系统栏
        │   ├── entryformability/
        │   │   └── EntryFormAbility.ets     ← 卡片生命周期：onAdd/onRemove/onUpdate
        │   ├── pages/
        │   │   └── Index.ets                ← Web 容器 + javaScriptProxy 注入 + 深链点导航
        │   └── widget/
        │       ├── WidgetSnapshot.ets       ← 协议唯一实现：解析/校验/新鲜度/倒计时/日期纯函数
        │       ├── WidgetStore.ets          ← preferences 落盘 + formProvider.updateForm
        │       ├── WidgetViewModel.ets      ← 信封 → 四行字（卡片共用的降级规则）
        │       ├── DeepLink.ets             ← EntryAbility → 页面 的跳转信箱
        │       └── pages/
        │           └── TodayCard.ets        ← 今日（4×2；v105 起唯一一张卡）
        └── resources/
            ├── base/
            │   ├── element/string.json      ← 能力/卡片描述文案
            │   ├── element/color.json       ← start_window_background = #191919
            │   ├── media/app_icon.png       ← ⚠ 占位图
            │   ├── media/startIcon.png      ← ⚠ 占位图
            │   ├── profile/main_pages.json  ← ["pages/Index"]
            │   └── profile/form_config.json ← 1 张卡的定义（v105：记账/作息/倒数随模块删除）
            └── rawfile/
                └── .gitkeep                 ← index.html 的落点（构建时才出现）
```

### 数据流（一条链，没有分叉）

```
页面 widgetSnapshot()  ──JSON.stringify──▶  WBWidget.publish(json)
                                                  │  javaScriptProxy（同步调用）
                                                  ▼
                                        Index.handlePublish()
                                        ├─ 体积检查（8KB 硬上限）
                                        ├─ parseSnapshot() 校验+归一化
                                        └─ 不 await，丢给后台 ──┐
                                                                ▼
                                                     WidgetStore.persist()
                                                     ├─ preferences.put(snapshot/savedAt) + flush
                                                     └─ for formId in formIds:
                                                          formProvider.updateForm(formId,{formData:raw})
                                                                │
                                                                ▼
                                                     卡片 @LocalStorageProp('formData')
                                                     → buildXxxVM() → 四行字
```

关键点：**卡片永远拿整包快照**，不拿「自己那张卡的字段」。
卡片收到的是同一个字符串，各自只读自己那一段。这样卡片数量增加时，
落盘、刷新、协议都不用改。

---

## 2. 构建步骤

### 第 1 步：准备环境

- DevEco Studio 5.0 及以上（需登录华为账号才能拉 HarmonyOS SDK）
- HarmonyOS NEXT 真机（**模拟器不能替代**：Web 组件、卡片、通知在模拟器上行为不可信，见 PRD 第七节）
- 真机开启：设置 → 关于手机 → 连点版本号进开发者模式 → 打开 USB 调试

### 第 2 步：同步页面 HTML

```sh
cd "$(git rev-parse --show-toplevel)"
cp "工作生活台.html" "native/harmony/entry/src/main/resources/rawfile/index.html"
ls -l "native/harmony/entry/src/main/resources/rawfile/index.html"   # 必须存在且约 590 KB
```

> 若 `native/sync-page.sh` 已补上，直接 `sh native/sync-page.sh` 即可，效果相同。

**不要**把 `index.html` 提交进 git（已在 `.gitignore` 里）。

### 第 3 步：用 DevEco Studio 打开工程

打开的是 **`native/harmony/` 目录**，不是仓库根目录。判据：DevEco 左侧能看到 `AppScope` 与 `entry` 两个节点。

首次打开时 IDE 可能会：
- 提示 SDK 版本不匹配 → 让它按 `5.0.0(12)` 同步
- 重写 `hvigor/hvigor-config.json5` → 正常，接受即可
- 在 `build-profile.json5` 里补上 `signingConfigs` → 正常

### 第 4 步：签名

`File → Project Structure → Signing Configs` → 勾 **Automatically generate signature**（需登录华为账号）。

⚠ 调试签名会绑定设备 UDID：换一台手机必须重新签名，否则 `hdc install` 报 `install failed due to grant request permissions failed`。
给别人装必须有 release 签名（`.p12` + `.cer` + `.p7b`，在 AGC 后台生成，不进仓库）。

### 第 5 步：运行

`Run → Run 'entry'`，选真机。

或命令行：

```sh
hdc install -r entry/build/default/outputs/default/entry-default-signed.hap
hdc shell aa start -a EntryAbility -b com.xiren.worklife
```

### 第 6 步：把卡片放上桌面

1. 先**打开一次 App**，让页面推一次快照（否则卡片只能显示「打开 App 刷新」）
2. 回到桌面，长按空白处 → **服务卡片 / 窗口小工具**
3. 找到「工作生活台」→ 选卡片 → 添加到桌面
4. 添加一次「今日」卡片

> 部分 HarmonyOS 版本里入口叫「服务卡片」，部分叫「窗口小工具」，都是同一个东西。

### 第 7 步（可选）：验深链

```sh
hdc shell aa start -a EntryAbility -b com.xiren.worklife --ps page billing
```

应当打开 App 并点击左侧/抽屉里的「记账」导航项。`page` 的取值只接受 `[a-z]+`，其他一律静默丢弃。

---

## 3. 真机验收清单

逐条勾。**第 6、7、9 条是这次改动真正的风险点**，其它更多是回归确认。

### 基础

- [ ] 冷启动 3 秒内看到界面，无白屏（启动图 → 页面）
- [ ] 「今日」卡能在「服务卡片」里找到并拖到桌面
- [ ] 每张卡在桌面上都有内容，不出现空白卡 / 只有背景色
- [ ] 卡片底色是实色 `#191919`，圆角可见，无透明叠字（PRD H-F14）
- [ ] 卡片在系统深色 / 浅色模式下都保持深色底（`colorMode: "auto"` 但底色写死）

### 刷新链路

- [ ] 在 App 里记一笔 → 回到桌面，卡片在 **5 秒内**更新（预期 1 秒内：500ms 防抖 + 一次 IPC）
- [ ] 连续快速输入（每 200ms 一个字）时，页面顶栏**不会**长期停在「保存中」（若会，说明 `publish` 被 await 住了）
- [ ] 打卡一个习惯 → 今日卡片的 `习惯 x/y` 变化
- [ ] 添加第二个纪念日 → 倒计时卡片切到最近的那个

### 生命周期（最容易翻车的部分）

- [ ] App 按 Home 退到后台 → 卡片保留上次内容，不变空
- [ ] App 从多任务里**划掉**（进程被杀）→ 卡片**仍然**显示上次内容，且不显示「打开 App 刷新」
- [ ] 重启手机 → 卡片还在，内容还在
- [ ] 移除一张卡片再重新添加 → 立刻显示当前数据（不是「打开 App 刷新」）
- [ ] 移除卡片后重新添加 → 仍正常刷新（`formIds` 清理生效）

### 跨零点与倒计时（协议第五节）

- [ ] 关掉「自动设置日期时间」，把系统日期改到 **+1 天**，重新添加倒计时卡片 → 天数**减 1**
- [ ] 把系统日期改到 **+2 天**（跨过 nextDate），重新添加卡片 → 自动翻到 `after`，显示 `after` 的剩余天数
- [ ] 再把日期改到 **+400 天**（跨过 after）→ 显示「已过期 · 打开 App 刷新」，**不再递减**（不允许出现负数天数）
- [ ] 把日期改到 **+10 天** → 卡片显示「数据已过期 · 打开 App 刷新」
- [ ] 挑一条 2 月 29 日的纪念日（每年重复），把系统日期设到 **平年的 2 月 28 日** 与 **3 月 1 日** → 天数应为 1 / 0 或 0 / -1（由页面折叠），**不得出现跳到 3 月 1 日后的错位**
- [ ] 恢复「自动设置日期时间」

> 为什么测「重新添加卡片」而不是干等：卡片不会自己重绘。`onAddForm` →
> `registerForm` → `updateForm` 是唯一一条「不打开 App、不改数据也能强制重绘」的路径，
> 正好用来验证「旧快照 + 新的本机今天」的折算是否正确。
> 真实的跨零点自动重绘依赖 `form_config.json` 里 `scheduledUpdateTime: "00:10"` 的日更回调。

### Web 容器

- [ ] 录入数据 → 杀进程 → 重开，数据还在（`domStorageAccess` 生效；漏了它 localStorage 会**静默**失效）
- [ ] 页面滚动、抽屉、弹窗都正常，无横向溢出
- [ ] 键盘弹起时输入框不被遮挡（PRD H-F11）
- [ ] 长按正文不弹系统「复制/搜索」菜单（PRD H-F10）

### 待确认项（PRD 已列出，必须实测）

- [ ] **`rawfile` 的 origin 是否属于 secure context**：在页面里执行
      `console.log(window.isSecureContext)`，看 App 日志输出 true / false。
      若为 false，`crypto.subtle` 等能力不可用（当前版本已剥离云同步，影响可控，但仍需记录结论）
- [ ] **`javaScriptProxy` 的注入时序**：冷启动后不切页、直接回桌面，卡片是否已经是最新数据
      （若为空，说明 `boot()` 里第一次 `widgetPublish` 早于注入完成）

---

## 4. 待真机确认（我拿不准的点）

按「最可能踩」的顺序排列。每条都写了**怎么快速验**。

### 4.1 `javaScriptProxy` 在 `onPageEnd` 之前是否已就绪 ★最可能出问题

`javaScriptProxy` 在 `build()` 里以属性形式注册。按文档，它在页面加载前生效；
但页面 `boot()` 在 `DOMContentLoaded` 就推了第一次快照，那一刻注入是否已完成，
我在本机无法证实。

- **症状**：App 打开后卡片一直是「打开 App 刷新」，要等第二次推送（切后台 / 再改一次数据）才更新
- **快速验**：在 `Index.handlePublish` 第一行加 `console.info('[WBWidget] publish in')`，
  以及在 `onPageEnd` 里加一条日志。若 `publish in` 出现在 `onPageEnd` **之前**，则注入早于加载完成，安全
- **若失败**：改用 `Web` 的 `onControllerAttached` 回调里调 `controller.registerJavaScriptProxy(...)`，
  或在 `aboutToAppear` 里注册。**页面侧不需要改**（协议 §2.1 的兼容壳只认对象存在与否）

### 4.2 `formBindingData` 的字段名对接

我用的是 `formBindingData.createFormBindingData({ formData: '<json>' })`，卡片侧
`@LocalStorageProp('formData')`。官方样例里键名是任意的，但**键名与 `@LocalStorageProp`
的字符串必须逐字一致**；一旦框架对键名有额外要求（比如某些版本要求数据键带 `$` 前缀的写法），
表现就是卡片永远读到默认值 `'{}'`。

- **症状**：卡片稳定显示「打开 App 刷新」，且 App 侧日志显示 `persist` 成功
- **快速验**：`onAddForm` 里写死 `{ formData: '{"v":1,...}' }` 一个假快照，看卡片有没有反应
- **对照**：若需改成 `$` 前缀，要同时改 `WidgetStore.refreshForm` 与卡片的 `@LocalStorageProp`

### 4.3 `form_config.json` 的字段与取值语义

- `defaultDimension` / `supportDimensions` 我写的是 `"2*4"`（4 宽 × 2 高）与 `"3*4"`（4 宽 × 3 高）。
  官方说明的格式是「行\*列」，但不同版本文档的表述有出入。若加卡片时尺寸不对，把这两个值对调即可
- `updateEnabled: true` + `updateDuration: 0` + `scheduledUpdateTime: "00:10"` 的组合是我理解的
  「每天 00:10 回调一次 `onUpdateForm`」。若行为不符（比如完全不回调），退路是把 `updateDuration` 设成 `1`
  （每 30 分钟）——代价是耗电
- `isDefault` 我只在记账卡上设了 `true`

### 4.4 卡片的尺寸单位

`window.designWidth: 720` + `autoDesignWidth: false` 意味着卡片内的数字是「720 设计稿像素」而非 vp。
`CARD_PADDING = 12`、`FONT_MAIN = 20` 这些常量都在 `WidgetViewModel.ets` 顶部，
真机看着太大/太小就只改那一处，所有卡片同步生效。

### 4.5 `@Watch` + `@LocalStorageProp` 在卡片运行时是否可用

若 `updateForm` 只更新 LocalStorage 而不重建组件，卡片就必须靠 `@Watch` 重算。
如果这个组合在卡片运行时不被支持：
- **症状**：卡片添加后正常，但后续 `updateForm` 不刷新（要移除再添加才变）
- **快速验**：改一笔数据，看卡片是否原地更新
- **退路**：把 `vm` 改成「`build()` 里现算」（`this.vmOf()`），代价是每帧多解析一次 1.5 KB JSON（可接受）

### 4.6 `preferences` 的跨进程并发

UIAbility（写 `snapshot` / `savedAt`）与 FormExtensionAbility（写 `formIds`）可能在不同进程，
各自持有独立的 `Preferences` 实例、读写同一个文件。我用「读-改-写 + 立即 flush」降低窗口，
但没有事务保证。极端情况下可能丢一个 formId，后果是那张卡少刷新一次（下次推送会自愈）。

### 4.7 `getContext(this)` 与 `setWindowSystemBarProperties`

两者在 API 12 都可用，但在更新的 SDK 上已被标记为过渡写法
（分别推荐 `this.getUIContext().getHostContext()` 与 `setWindowSystemBarStyle`）。
当前按 12 写，编译若有 deprecated 警告可忽略。

### 4.8 `WidgetStore.listFormIds` 里 `ValueType → string[]` 的类型收敛

`store.get()` 返回 `ValueType` 联合类型，我用 `Array.isArray()` 收窄后再 `as Array<string>`。
若 ArkTS 在该版本上不接受这次断言，改成「把 `formIds` 存成 JSON 字符串」即可（一个 `put`/`get` 的改动）。

### 4.9 `preferences.getPreferences(context, name)` 的重载

API 12 同时存在 `getPreferences(context, name)` 与 `getPreferences(context, options)`。
我用前者。若报重载不匹配，改成后者并传 `{ name: 'wb_widget' }`。

---

## 5. 协议落点（改协议前先看这里）

| 协议条款 | 实现位置 |
|---|---|
| §2 契约：只传一个字符串、同步返回、不抛异常 | `pages/Index.ets` → `WidgetBridge.publish()` / `handlePublish()` |
| §2.1 兼容壳 | 页面侧实现（`widgetHost()`），壳侧只保证注入名是 `WBWidget` |
| §3 信封校验（v 整数且 ≤ 本机 / 必填缺失即整包忽略） | `widget/WidgetSnapshot.ets` → `parseSnapshot()` |
| §4 四卡字段与容错（单卡 null 不拖垮整包） | `WidgetSnapshot.ets` → `parseBilling/parseToday/parseRoutine/parseCountdown` |
| **§5 倒计时跨零点：只翻一跳** | **`WidgetSnapshot.ets` → `countdownView()`** |
| §5 纯 Y/M/D 相减、禁用时区与夏令时 | `WidgetSnapshot.ets` → `daysBetween()`（`Date.UTC` + `/86400000`） |
| §5 禁令：不得做「+1 年」推算 | 全仓无任何年份加减；`daysBetween` 之外没有日期构造 |
| **§6 过期降级（>7 天四卡统一文案 / dated 加角标 / running 按 upcoming）** | **`WidgetSnapshot.ets` → `freshness()`**，落到 UI 在 **`WidgetViewModel.ets` → `buildBillingVM / buildTodayVM / buildRoutineVM / buildCountdownVM` 的 `FRESH_STALE` / `FRESH_DATED` 分支** |
| §6 v 大于本机 → 保留上一次 | `handlePublish` 解析失败直接 `return`，盘上旧快照不动 |
| §7 体积（软 2KB / 硬 8KB） | `Index.handlePublish()`（超 8KB 拒收）+ `WidgetSnapshot.utf8ByteLength()` |
| §8 落盘用 preferences、不碰 localStorage | `widget/WidgetStore.ets`（库名 `wb_widget`） |
| §9.1 只读 | 卡片无交互；**点击打开 App 本次未实现**（见第 6 节） |

### 「过期降级」具体决策表

| 原生看到 | 记账 | 今日 | 作息 | 倒计时 |
|---|---|---|---|---|
| 解析失败 / 无快照 | 「打开 App 刷新」 | 同 | 同 | 同 |
| 单卡为 `null` | 本期没有账本数据 | 今天没有要处理的事 | 今天没有安排 | 未设置纪念日 |
| `date` = 今天 | 全量 | 全量 | 全量 | 按 `nextDate` 现算 |
| `date` ≠ 今天（≤7 天） | 主数字照旧，脚注换成「截至 MM-DD」，**不显示「今日支出」** | 脚注换成「截至 MM-DD」，**不显示 due3** | `current` 置空、`running` → `upcoming`，**不显示 inMin** | 按协议 §5 重算，脚注加「截至 MM-DD」 |
| 相差 > 7 天 | 「数据已过期 · 打开 App 刷新」 | 同 | 同 | 同 |
| `countdown` 连 after 都过了 | — | — | — | 「已过期 · 打开 App 刷新」 |

两个「不显示」值得单独说明，因为它们是**数据正确性**问题而不是审美问题：

- **`todayOut`** 是页面那天的「今日支出」。本机今天早就不是那一天了，继续标「今日」是假话
- **`next.inMin`** 是相对页面那个 `now` 算的分钟数，跨天后整体偏小，
  显示「还有 5 分钟」比不显示更糟

同理 `due3`（3 天内到期）也是相对页面当天的口径。

---

## 6. 已知未实现 / 与设计的偏差

| 项 | 状态 | 说明 |
|---|---|---|
| 卡片点击打开 App 并跳到对应页（协议 §9.1） | **未实现** | 需要在卡片里调 `postCardAction`。它是卡片运行时的全局函数，我无法在本机确认它在 ArkTS 卡片里的可用性；一旦不可用，**四张卡会一起编不过**。深链本身已经通了（`want.parameters.page` → `DeepLink` → 点导航），补上只是一个 `onClick` + `postCardAction(this, {action:'router', ...})`，等真机确认后再加 |
| PRD H-F03 数据写穿到 preferences | 不在本次范围 | 那是另一条桥（`WBStore`），与快照桥是两件事 |
| PRD H-F04/H-F05 导入导出 | 不在本次范围 | |
| PRD H-F06 返回键接管 | 不在本次范围 | |
| PRD H-F09 本地通知 | 不在本次范围 | |
| 卡片进度环 / 图标等装饰 | 未做 | 一屏只放得下十来个字段，装饰会挤掉信息 |
| 真分层图标 | **占位图** | `AppScope/resources/base/media/app_icon.png` 等三张是程序生成的占位图（512×512），发布前必须替换 |

`javaScriptProxy` 的 `object` 参数我用了一个**类实例**（`WidgetBridge`）而不是内联对象字面量。
ArkTS 对对象字面量的类型收敛比 TS 严格，内联写法在部分 SDK 版本上会报
`object literal must correspond to some explicitly declared class or interface`。
语义与官方样例完全一致（`name` / `methodList` / `controller` 三件套不变），只是换个写法保证能过编译。

### 6.1 与 Android 壳（`native/android/`）的对齐结果

写完之后我去读了同协议的另一端实现（`WidgetSnapshot.kt` / `WidgetCard.kt` / `DayMath.kt`），
把**判定规则**逐条对齐了——两端对同一份输入必须得出同一个结论，否则同一个页面 bug
会在两个平台上表现成两种故障。已对齐的：

| 规则 | 对齐后 | 说明 |
|---|---|---|
| 体积阈值口径 | **UTF-8 字节** | Android 用 `toByteArray(UTF_8).size`，鸿蒙用手写的 UTF-8 计数器（`utf8ByteLength`），二者等价，都不是字符数 |
| 单卡结构坏掉 | **整包拒收** | 卡为 `null` 照收（页面侧隔离）；卡存在却缺字段/不是对象 → 拒收，保留上一包好数据。我最初的实现是「坏卡单独变 null」，已改成与 Android 一致 |
| 过期阈值 | **有符号** `daysBetween(pageDate, today) > 7` | 不取绝对值。`date` 在未来（时钟超前）只会判 `dated`，不会吓唬用户说「数据已过期」 |
| `v` 校验 | 必须是整数 | `1.5` / `"1"` 不合法，不做四舍五入 |
| `time` 校验 | 只要求非空字符串 | 不校验 `HH:MM`：卡片不显示它，校验格式只会增加误拒风险 |
| 不认识的 `routine.state` | 降级为 `none` | 不整包拒收：一张卡显示「今天没有安排」比四张卡一起消失损失小 |
| `countdown.nextDate` / `after` 非法 | 整包拒收 | 这张卡的唯一计算依据坏了，没法降级 |
| `countdown.diff` | **不使用** | 推送那一刻的天数，隔夜就错。真值只由 `nextDate`/`after` + 本机今天现算 |
| 倒计时标题 | 用**纪念日名**，没有名字才用「倒计时」 | 名字比品类有用 |
| 倒计时翻一跳 | `nextDate → after`，只翻一次 | 两端同一套伪代码，逐行对得上 |

仍**故意不同**的三处（都是文案/取舍层面的，不影响判定）：

| 项 | 鸿蒙 | Android | 为什么 |
|---|---|---|---|
| 无快照 / 解析失败 的文案 | 「打开 App 刷新」 | 「暂无数据 · 打开 App 同步一次」 | 本次任务的硬要求写的是前者。若要统一，改 `WidgetSnapshot.TEXT_OPEN_APP` 一处即可 |
| `routine.next.inMin` 在 dated 态 | **不显示**，换成「截至 X」 | 照原样显示 | `inMin` 是相对**页面**那个 now 算的，跨天后整体偏小，显示「还有 5 分钟」比不显示更糟。这是我判断 Android 侧的一处小 bug |
| 「多久以前」相对时间 | 不显示 | 显示在 foot | 鸿蒙卡片按本次设计只有标题/主数字/脚注三层（4×2 放不下第五行）；跨天的新鲜度靠「截至 X」角标表达 |

---

## 7. 协议歧义（报给协议作者，我没有自作主张改协议）

1. **`routine.next.inMin` 的时间基准没写。** ★ 这一条两端现在**不一致**，需要裁决。
   如果它是「相对推送时刻的 now」，那么 App 只要一天不开，卡片上的「还有 X 分钟」就是错的。
   我按「不重算、dated 态不显示、只留『截至 X』」处理；Android 壳照原样显示。
   建议协议补一句「`inMin` 仅在 `date === 本机今天` 时有效」；
   或者允许原生用 `next.date + next.start - 本机 now` 现算（这是同日时分差，不涉及第五节禁止的日期推算），
   那样两端都能给出正确值，且不违反「不得做日期推算」的禁令。

2. **`countdown.diff` 的用途没写。**
   字段表说它是「推送时刻算好的天数」，但卡片若照用就会跨零点不更新。
   我一律忽略 `diff`、只用 `nextDate` / `after` 现算。**Android 壳也是这么做的**（`WidgetCard.countdownCard` 的注释明确写了「刻意不使用」），
   所以这条实际上已经是两端一致的约定，建议补进协议正文，避免第三端又去用 `diff`。

3. **「体积软上限 2KB / 硬上限 8KB」没说是字节还是字符。**
   中文一个字在 UTF-8 里是 3 字节。我按 **UTF-8 字节** 算（更严格）。
   **Android 壳也按 UTF-8 字节**，两端一致；但仍建议在协议里写明，否则第三个平台很容易按字符数实现。

4. **「距 `date` 超过 7 天」在 `date` 位于未来时怎么算。**
   我原实现取绝对值（未来 8 天也判 `stale`），后改为**有符号**判定，与 Android 壳
   （`staleDays > MAX_STALE_DAYS`）一致：`date` 在未来时只判 `dated`。
   理由是时钟错乱时不该吓唬用户说数据全过期。**这是两端已经统一的解释，不是我的单方面决定**，但仍应由协议正文确认。

5. **`billing.month` 与「本月」的语义在 dated 态会打架。**
   协议规定 `month` 取 `date` 的月份（不是用户翻到的月份），这没问题；
   但没说卡片标题该显示 `month` 还是「本机当前月」。我照抄 `month` 并加「截至 X」角标——
   于是可能出现「记账 · 2026-10 …… 截至 11-03」这种组合。是否要改成「按本机当前月标注」请裁决。

6. **`billing.topAcct` 有字段但四张卡都不用。**
   卡片一屏放不下，且 `accounts` 已经表达了「有几个账户」。保留在协议里没问题，
   只是提醒：目前它是一个没有消费者的字段。若后续要做「余额卡」再用。

7. **`after` 在 `repeat === '不重复'` 时协议说页面填 `null`，但没说原生必须忽略。**
   我的实现是「有合法日期就用」，对 `不重复` 也不特判——这样即使页面将来多填了 `after`
   也不会崩，但语义上会多翻一跳。请确认是否要加 `repeat === '每年'` 的前置条件。

---

## 8. 一张纸的排错指南

| 现象 | 先看哪儿 |
|---|---|
| 卡片显示「打开 App 刷新」，App 里数据正常 | 4.1（注入时序）→ 4.2（field 名）→ 抓 `[WBWidget] publish in` 日志 |
| 卡片一直显示「数据已过期 · 打开 App 刷新」 | 手机日期、`env.date`、`daysBetween()`。多半是时区/日期没对齐 |
| 卡片内容变了但数字不对 | 看 `preferences` 里 `snapshot` 的实际内容：`hdc shell "cat /data/app/el2/100/database/com.xiren.worklife/entry/rdb/wb_widget*"`（路径随版本变化，用 DevEco 的 Device File Browser 更省事） |
| 加卡片时找不到「工作生活台」 | `form_config.json` 是否被解析（看构建日志）、`metadata.resource` 是否指向 `$profile:form_config` |
| 页面顶栏永远停在「保存中」 | `publish` 被 `await` 了 —— 检查 `handlePublish` 有没有写成 `async`/`await` |
| 数据重开就丢 | `domStorageAccess(true)` 是否漏了（PRD H-F02 点名的那一条） |
