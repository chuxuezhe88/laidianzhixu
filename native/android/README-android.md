# Android 壳 + 桌面小组件 · 实现说明

> ⚠️ **v105 变更**：记账 / 作息 / 倒数纪念日 三张卡随对应模块删除（v94 / v97 / v100），外壳只剩「今日」一张。
> 下文凡称「四张卡 / 四卡」处均为历史描述，实际注册以 `AndroidManifest.xml` 与 `form_config.json` 为准，
> 由 `tools/check-native.mjs` 对账（快照生产者键 ↔ 原生注册表 ↔ 卡片源文件）。

> 协议唯一真相：`docs/ARCH-Widget-Bridge.md`（v1）。
> 壳的既定决策：`docs/PRD-Android.md`。
> 本文件只描述 `native/android/` 这一份实现**做了什么、怎么验、哪里还不确定**。

## 0. 边界

**做了**：WebView 外壳（本地资源加载 + 桥注入 + 返回键 + 深链跳页）、`WBWidget.publish` 桥、
快照落盘、桌面小组件（v105 起只剩「今日」）的渲染与过期降级；记账 / 作息 / 倒数三张随模块删除。

**没做（本轮范围外，见 §7）**：JSON 导入导出（SAF）、本地通知、A-F03 的 localStorage 原生镜像、
A-F06 的「弹窗 → 详情 → 抽屉 → 退出」逐级回退。这四项在 PRD 里是 P0/P1，但不在本次任务书内，
**不要以为它们已经存在**。

**不要**在任何情况下修改仓库根的 `工作生活台.html`、`_qa/`、`docs/`、`release/`、`*-备份.html`。
页面 HTML 不进版本库副本：`assets/index.html` 由 `native/sync-page.sh` 生成（见 §5）。

## 1. 目录结构

```
native/android/
├── settings.gradle.kts                     # 仓库源 + 模块声明（Gradle 8.7）
├── build.gradle.kts                        # 插件版本：AGP 8.5.2 / Kotlin 1.9.24
├── gradle.properties                       # AndroidX、并行构建
├── gradle/wrapper/gradle-wrapper.properties # distributionUrl = gradle-8.7-bin.zip
├── .gitignore                              # assets/index.html、build/、签名材料不入库
└── app/
    ├── build.gradle.kts                    # 包名/版本/编译参数/依赖（只有 core-ktx + webkit）
    ├── proguard-rules.pro                  # 将来开混淆时的兜底 keep 规则
    └── src/main/
        ├── AndroidManifest.xml             # 1 个 Activity + 4 个 widget receiver，无权限
        ├── assets/.gitkeep                 # index.html 由 sync-page.sh 生成
        ├── java/com/xiren/worklife/
        │   ├── MainActivity.kt             # WebView 壳：asset loader / 桥注入 / 返回键 / 深链
        │   ├── WidgetBridge.kt             # @JavascriptInterface publish(json)：吞异常、同步返回
        │   ├── WidgetSnapshot.kt           # 数据类（Envelope/Today）+ 解析校验（v105 起只剩今日卡）
        │   ├── SnapshotStore.kt            # SharedPreferences("wb_widget") 落盘
        │   ├── WidgetCard.kt               # ★ 快照 → 卡片文案：过期降级、跨天角标
        │   ├── WidgetText.kt               # 相对时间、片段拼接
        │   ├── DayMath.kt                  # 纯日历天运算（无时区、无夏令时、不做日期推算）
        │   ├── WidgetViews.kt              # 卡片文案 → RemoteViews + 整卡点击 PendingIntent
        │   ├── WidgetUpdater.kt            # 刷新入口：一次取「本机今天」，刷所有卡片
        │   ├── BaseWidgetProvider.kt       # onUpdate / onAppWidgetOptionsChanged
        │   └── TodayWidgetProvider.kt      # 今日（4×2）→ page=home（v105 起唯一一张卡）
        └── res/
            ├── layout/activity_main.xml     # 只有一个 WebView
            ├── layout/widget_today.xml      # v105：记账/作息/倒数的布局随模块删除
            ├── xml/widget_today_info.xml    # minWidth/minHeight、updatePeriodMillis=0、resizeMode
            ├── drawable/widget_bg.xml       # #191919 + 16dp 圆角
            ├── drawable/ic_launcher_foreground.xml
            ├── mipmap-anydpi-v26/ic_launcher.xml  # 自适应图标（minSdk 26，无需密度图）
            ├── values/{strings,colors,themes}.xml
```

## 2. 链路

```
页面 widgetPublish()  →  WBWidget.publish(json)  →  SnapshotCodec.decode  →  SnapshotStore.save
                                                                             ↓
                                                          WidgetUpdater.refreshAll（刷所有卡片）
桌面卡片点击  →  PendingIntent(MainActivity, page=xxx)  →  页面加载完成后 click('.nav-link[data-page=xxx]')
```

卡片**只读**（协议第九节第 1 条）：卡片上没有「记一笔 / 打卡」任何入口。

## 3. 协议落点对照表

| 协议 | 实现位置 |
|---|---|
| 信封字段 `v/generatedAt/date/time` + today 可空 | `WidgetSnapshot.kt` → `Envelope` / `SnapshotCodec.accept` |
| `v` 存在且为整数、`v` > 本机支持则整包忽略、`v` < 1 按 1 处理 | `SnapshotCodec.readVersion` + `accept` |
| JSON 解析失败 / 必填缺失 → 整包忽略 | `SnapshotCodec.decode` / `requiredText` / `requiredNumber` / `card()` |
| 体积软上限 2 KB / 硬上限 8 KB | `SnapshotCodec.decode`（`SNAPSHOT_SOFT_LIMIT_BYTES` / `HARD_LIMIT_BYTES`） |
| `billing` 六个分字段 + `accounts` + `topAcct` | `Billing` / `TopAccount` / `readBilling` / `readTopAccount` |
| `today` 六个整数字段 | `TodayStat` / `readToday` |
| `routine.state` 四态 + `current/next` 同构 + `inMin` | `Routine` / `RoutineSlot` / `readRoutine` / `readSlot` |
| `countdown` 六字段（含 `after` 可空） | `Countdown` / `readCountdown` |
| 金额整数分、原生加 ¥ 与两位小数 | `WidgetText.yuan`（纯整数：`/100`、`%100`、手写千分位） |
| 时间 `HH:MM` 原样 | `WidgetText.slotWindow` / `routineCard`（不做 12/24 小时制转换） |
| 差值只用 `Date.UTC` 日历天 | `DayMath.daysBetween`（`LocalDate` + `ChronoUnit.DAYS`，等价实现，理由见文件注释） |
| `generatedAt` 超前本机时钟不作废、只把「多久以前」钳到 0 | `WidgetText.elapsed`（`delta > 0 ? delta : 0`） |

## 4. 两条核心规则的具体实现位置

### 4.1 过期降级

| 判据 | 行为 | 文件:函数 |
|---|---|---|
| 无快照 / 落盘解析失败 | 卡显示「暂无数据 · 打开 App 同步一次」 | `WidgetCard.kt:WidgetLogic.card` → `emptyCard` |
| 距 `date` **> 7 天** | 卡片显示「数据已过期 · 打开 App 刷新」（标题保留） | `WidgetLogic.card`（`MAX_STALE_DAYS`） |
| `date == 本机今天` | 全量正常 | 各 `xxxCard` |
| `date != 本机今天` | ① `routine.current` 置空、`running` 落到 upcoming 分支渲染 → `WidgetLogic.routineCard`（`val current = if (stale) null else routine.current`）<br>② `billing` 的 foot 换成「截至 M-D」，且与相对时间互斥 → `WidgetLogic.billingCard`<br>③ 倒计时按 §4.2 重算 → `WidgetLogic.countdownCard` | 见左 |
| `generatedAt` 超前 | 不阻断，相对时间钳到 0 | `WidgetText.elapsed` |

补充一条**故意的取舍**：跨天但未超 7 天的作息卡，若 `current`/`next` 都为空，显示
「快照停在昨天 / 打开 App 刷新」（`TEXT_STALE_TITLE` / `TEXT_STALE_HINT`），
**不复用**「数据已过期」那句 —— 那句是卡片的强提示，只保留给 > 7 天。

### 4.2 倒计时只能翻一跳

`WidgetCard.kt:WidgetLogic.countdownCard`，逐条对应协议第五节：

```kotlin
var target = first                                  // nextDate
var days   = DayMath.daysBetween(today, target)      // 纯 Y/M/D 相减
if (days < 0L) {                                    // 只翻一跳
    val after = DayMath.parseYmd(countdown.after)
    if (after != null) { target = after; days = DayMath.daysBetween(today, target) }
}
if (days < 0L) return WidgetCard(title, TEXT_COUNTDOWN_PAST, ...)   // 不再递减
```

三条禁令的落实：

1. **不保存「几月几日 + 每年」**：`Countdown` 只有 `nextDate` / `after` 两个绝对日期字符串，没有月日、没有年份规则。
2. **不做「+1 年」推算**：全工程唯一的时间运算就是 `DayMath.daysBetween`；`DayMath` 里没有任何
   `plusYears` / `LocalDate.of(y+1, ...)`。2/29 折算只发生在页面 `cdTargetOf`，原生拿到的是已折平的日期。
3. **只翻一跳**：`after` 只在第一次为负时被读一次，之后无论过多久都固定显示
   「已过期 · 打开 App 刷新」（`TEXT_COUNTDOWN_PAST`）。

`Countdown.diff` **刻意不用**：那是「推送那一刻」的天数，隔夜就错。
`originDate` 同理不上卡。这两个字段仍按协议解析并保留在模型里，方便以后排查。

## 5. 构建步骤

> ⚠️ 本机没有 Android SDK / Gradle，**下面每一步都没有在本机跑过**（见 §7）。

**第 1 步：把页面复制进 assets（每次改页面都要重跑）**

```bash
# 仓库根执行
bash native/sync-page.sh
```

`native/sync-page.sh` 不在本次允许新建的目录内（约束：只新建 `native/android/` 下的文件），
所以本目录里没有它。它需要做的事只有一件，可以先用一行命令替代：

```bash
cp "工作生活台.html" native/android/app/src/main/assets/index.html
```

（**必须**叫 `index.html`：`MainActivity.START_URL` 写的是
`https://appassets.androidplatform.net/assets/index.html`，改名会直接 404 白屏。）

**第 2 步：用 Android Studio 打开 `native/android/`**

- 选择该目录作为 Gradle 工程根（不是仓库根）。
- 首次同步会下载 AGP 8.5.2 / Kotlin 1.9.24 / Gradle 8.7 发行版。
- 仓库里**没有** `gradle/wrapper/gradle-wrapper.jar` 与 `gradlew`（二进制不入库）。
  Android Studio 会自己补；命令行则先跑一次 `gradle wrapper --gradle-version 8.7`。

**第 3 步：真机运行**

```bash
./gradlew :app:installDebug
# 深链自测（不经过卡片）
adb shell am start -n com.xiren.worklife/.MainActivity --es page billing
adb shell am start -n com.xiren.worklife/.MainActivity --es page routine
```

**第 4 步：release APK**

```bash
./gradlew :app:assembleRelease     # 需先配 signingConfig（keystore 绝不入库）
```

体积目标 ≤ 6 MB（PRD §五）。`minifyEnabled=false`，所以体积主要来自 WebView 与 androidx 依赖。

## 6. 真机验收清单

**A. 卡片能否添加**
- [ ] 长按桌面 → 小组件 → 找到「工作生活台 · 记账 / 今日 / 作息 / 倒数纪念日」四项，名称与预览不重叠
- [ ] 「今日」能拖到桌面，初始内容为「暂无数据 · 打开 App 同步一次」（未推送过时）
- [ ] 首次打开 App 后，卡片在 **2 秒内** 变成真实数据
- [ ] 拉伸卡片（横/竖）后内容仍在，不被裁一半（验 `onAppWidgetOptionsChanged`）
- [ ] 点击卡片 → 仪表盘（page=home）

**B. 刷新延迟**
- [ ] App 里改一笔账 → 切到桌面，**1 秒内**记账卡金额变化（`WidgetUpdater` 直连 `updateAppWidget`）
- [ ] 新增一条行动 → 切桌面，今日卡「行动 N 项」同步变化
- [ ] 连改 10 次（每次间隔 500ms）后卡片最终值 = 最后一次的值，没有落回旧值
- [ ] 顶栏不会停在「保存中」（桥必须同步返回；若卡住，问题在 `publish` 抛异常或阻塞）

**C. 杀进程 / 重启**
- [ ] 最近任务划掉 App → 桌面卡片**保留上次内容**（不是空白、不是「暂无数据」）
- [ ] 划掉后再冷启动 → 首帧推一次，内容与划掉前一致
- [ ] **重启手机** → 桌面卡片自动恢复内容（`onUpdate` 会重跑，读 SharedPreferences）
- [ ] 系统设置里「强行停止」App → 卡片仍显示上次内容

**D. 跨零点倒计时（本次核心）**
- [ ] 建一个「明天」的纪念日 → 卡显示「还有 1 天」；把系统日期改到明天 → 卡显示「就是今天」；再改到后天 → 显示「还有 1 天」（`after` 生效，只翻一跳）
- [ ] 连续把日期往后拨 **3 天以上**（`after` 也过期）→ 卡固定显示「已过期 · 打开 App 刷新」，**不出现负数、不出现「-1 天」**
- [ ] 「每年」的纪念日 = 2/29：把日期拨到 2027-02-28 → 卡显示 2-28（页面侧折算），原生不出现 3-01
- [ ] 跨零点后打开 App 一次 → 卡片回到正常天数（快照刷新）

**E. 跨天其它卡**
- [ ] 把系统日期往后拨 1 天，不打开 App → 记账卡 foot 出现「截至 M-D」；作息卡不再显示昨天的时段「进行中」
- [ ] 把系统日期往后拨 8 天，不打开 App → 卡片显示「数据已过期 · 打开 App 刷新」
- [ ] 打开一次 App → 卡片恢复正常

**F. 时区 / 12 小时制**
- [ ] 系统语言切英文 + 「使用 24 小时制」关掉 → 卡上时间仍是 `14:00`，没变成 `2:00 PM`（`HH:MM` 原样直显）
- [ ] 时区改到 UTC-8 / UTC+13 → 倒计时天数变化不超过 1 天，不出现跳 2 天

**G. 断网 / 飞行模式**
- [ ] 飞行模式下冷启动 → 页面正常打开（asset loader 是本地拦截）
- [ ] 飞行模式下改数据 → 卡片正常刷新
- [ ] 若出现白屏或 `net::ERR_*`，记录到 §7 第 1 条

**H. 视觉 / ROM 差异**
- [ ] 深色卡片 `#191919` 与桌面壁纸对比度足够，文字不糊
- [ ] 圆角在桌面（尤其第三方 Launcher / 厂商桌面）表现为圆角，不是直角、不是四角有黑边
- [ ] 系统浅色模式下卡片仍是深色（不跟随系统反色）
- [ ] 中文字体无方块字；`¥` 符号正常显示（不是 `?`）

## 7. 待真机 / 待编译确认（**以下均未验证**）

本机没有 Android SDK 与 Gradle，代码是贴着官方 API 写的，但**没有编译过、没有跑过**。
按「最可能出问题」排序：

1. **`WebViewAssetLoader` 是否需要 INTERNET 权限**
   Manifest 没申请。理论上资产拦截不发真实请求；但部分 WebView 版本在加载 `https://` scheme 时
   仍可能因缺权限报 `net::ERR_ACCESS_DENIED` / `ERR_CACHE_MISS`。
   验：飞行模式下冷启动，看是否白屏；`adb logcat | grep -i chromi`。
   若需要，加 `<uses-permission android:name="android.permission.INTERNET" />`，并在隐私说明里补一句。

2. **`addJavascriptInterface` 在 targetSdk 34 的可见性 / 注入时机**
   已按「`loadUrl` 之前注入」写。风险点是：`publish` 在页面 `boot()` 的**首帧**就被调用
   （`widgetPublish('boot')`），如果那一刻注入还没完成，首推会静默丢失。
   验：冷启动后立刻看卡片是否在本轮就更新；`adb logcat -s WB.Bridge` 有无日志。

3. **`WebViewClientCompat.shouldInterceptRequest` 的重写签名**
   androidx.webkit 里该方法是 `@Nullable WebResourceResponse shouldInterceptRequest(WebView, WebResourceRequest)`，
   本实现按此签名重写；若编译报「overrides nothing」，说明版本签名不同，改回 framework 的
   `WebViewClient` 即可（`WebViewAssetLoader` 不依赖 compat）。
   同类风险：`onPageFinished` 的 `url` 可空性标注差异（本实现用 `String?`）。

4. **`android:description` / `targetCellWidth` / `targetCellHeight`（API 31+ 属性）**
   在 compileSdk 34 下应能编译；在 Android 8–11 上会被忽略。若 aapt 报属性不存在，
   删掉这三行，只留 `minWidth/minHeight`。

5. **卡片圆角在各 ROM 的表现**
   `drawable/widget_bg.xml` 是 shape + `corners android:radius="16dp"`。
   部分国产桌面会把小组件背景槽位裁成自己的圆角，出现「圆角里套圆角」或四角黑边。
   验：见 §6-H。若难看，改法是给根布局 `android:clipToOutline` 无解（RemoteViews 不支持），
   只能把 radius 调小或改成 `#191919` 直角 + 让桌面自己裁剪。

6. **`RemoteViews` 里 `layout_weight` + `gravity="bottom"` 的表现**
   tv_foot 用 `0dp + weight=1 + gravity=bottom` 顶到卡片底部。若某些 Launcher 上 foot 消失，
   改成固定 `wrap_content` + `layout_marginTop`。

7. **`SharedPreferences.apply()` 与杀进程的竞态**
   `publish` 之后立刻 `refreshAll`，读的是同进程内存值，必然读到新值；但「写盘完成前进程被杀」
   理论上可能丢最后一次快照（概率极低）。验：§6-C。若真丢，把 `apply()` 换成 `commit()`
   （桥线程不是 JS 主线程，几毫秒可接受）。

8. **返回键在 Android 13+ 预测性返回下的行为**
   用的是 `onBackPressed()`（未开 `enableOnBackInvokedCallback`）。若真机上返回键直接退出、
   没有先 `goBack()`，改为 `OnBackInvokedDispatcher`（API 33+）。
   另外：页面是单页应用，内部弹窗/抽屉不会产生 history，所以 `canGoBack()` 常为 false →
   多数情况下返回键会直接退出。这符合本次任务书，但**不满足 PRD A-F06**（见 §8）。

9. **`java.time` 在 minSdk 26 的可用性**
   26 起 framework 自带，无需 desugaring。若想支持更低版本必须开 core library desugaring。

10. **冷启动 2 秒内出界面（PRD 成功判据 1）**
    580 KB 级 HTML + 首帧渲染，中端机是否达标未知。

## 8. 本轮未实现（明确范围外，别当成 bug）

| PRD 编号 | 功能 | 状态 |
|---|---|---|
| A-F03 | localStorage → SharedPreferences 镜像兜底 | **未实现**（本轮只镜像"小组件快照"这一份派生数据） |
| A-F04 / A-F05 | JSON 导出 / 导入（SAF） | **未实现**（PRD §二 指出 `<a download>` 与 `<input type=file>` 在 WebView 完全失效） |
| A-F06 | 弹窗 → 详情 → 抽屉 → 退出 的逐级回退 | **未实现**（需页面侧先暴露 `canGoBack` 查询） |
| A-F09 | 番茄钟 / 作息本地通知 | **未实现** |
| A-F12 | 设置页 5 个文件按钮的渠道裁剪 | **未实现**（属页面侧改动，本轮禁改页面） |
| A-F13 | 应用信息页 | **未实现** |
| §六 | keystore 与 V2/V3 签名 | **未配置** |

## 9. 协议歧义（**报出来，不自行改协议**）

1. **`routine.state` 与 `current/next` 的一致性**
   协议允许 `state=running` 而 `current=null` 吗？跨天降级要求「`current` 置空、`running` 按 `upcoming` 渲染」，
   那就必然出现 `state=running & current=null` 的组合。我的处理：`current` 空时按 `next` 渲染；
   `next` 也空时显示「快照停在昨天 / 打开 App 刷新」。**如果协议希望这种情况下 state 也一并改写，请明确。**

2. **跨天但 ≤ 7 天时，作息卡的文案**
   协议只说「四卡统一显示过期提示」适用于 > 7 天。1–7 天这一段，作息卡既不能显示昨天的「进行中」，
   也没有指定文案。我用「快照停在昨天 / 打开 App 刷新」。**需要产品确认这句是否可接受**
   （其他三张卡在这一段仍是正常数字 + 「截至 M-D」角标 / 重算后的倒计时）。

3. **`billing.accounts = 0` 与 `topAcct = null` 时是否要隐藏余额行**
   我始终显示 `余额 ¥0.00`（无账户 = 0，协议 4.1 表就是这么定义的）。若希望无账户时不显示余额，请说。

4. **`countdown` 全空（没有纪念日）时卡显示什么**
   页面 `anniversaryNearest` 返回 null → `countdown: null`。我显示「暂无数据 · 打开 App 同步一次」。
   协议未定义「有卡但没数据」的文案。

5. **体积硬上限 8 KB 的判定单位**
   我按 UTF-8 字节数算（`raw.toByteArray(UTF_8).size`）。中文名 24 字符 ≈ 72 字节，
   `JSON.stringify` 未必转义。若协议原意是「字符数」，两者在小体积下无差别，超大包时才有分歧。

6. **`after` 与 `repeat` 的一致性**
   协议说「不重复 → `after` 为 null」。我**不校验**这种一致性（`repeat=不重复` 但 `after` 非空时，
   仍会用它翻一跳）——因为翻一跳对用户无害，而整包拒收会让四卡一起停在旧数据。**如需严格拒收请明确。**

7. **深链 `page` 的取值集合**
   任务书给的是 `billing` / `home` / `routine` / `countdown`，我按 `^[a-z]{1,16}$` 放行。
   页面实际的 `data-page` 全是大写外的小写词（`action`/`checkin`/`focus`/`task`/`habit`/`level`/`report`/`review`/…），
   所以 `--es page task` 也能直接跳。**是否需要收紧成固定四个值？**

8. **`native/sync-page.sh` 归属**
   任务书提到它，但硬约束只允许新建 `native/android/` 下的文件，所以我没有创建它。
   构建步骤里给了等价的一行 `cp`。**需要谁来落地这个脚本？（建议它同时校验：文件存在、
   复制后大小 > 400 KB、目标必须叫 index.html。）**

9. **`date` 比本机今天还晚（页面时钟超前）时怎么算**
   协议只规定了「`generatedAt` 超前不阻断」，没说 `date` 超前。我的处理：`date != 今天` 一律按跨天降级走，
   所以会显示「截至 <未来某天>」（角标日期是未来）。不掐掉、不报警，因为用户改了系统时间才会出现。
   **若希望这种情况下直接判过期，请明确。**

## 10. 本机展示取舍（协议未规定，我按 4×2 / 4×3 的物理尺寸定的）

| 卡 | 标题 | 行 1 | 行 2 | 行 3 | foot |
|---|---|---|---|---|---|
| 记账 4×3 | `记账 · 11月` | 本月支出 ¥x | 本月收入 ¥x | 今日 支出 ¥x · 收入 ¥x | 余额 ¥x · N 户 · 3 分钟前（跨天换成「截至 M-D · 余额 ¥x · N 户」） |
| 今日 4×2 | `今日` | 行动 N 项 · 任务 d/t | 习惯 d/t · 3 天内 N 条 | —（GONE） | 截至/相对时间 |
| 作息 4×2 | `作息` | 时段标题 / 「今天没有作息安排」 | `14:00-15:30 进行中`（含「已打卡」）/ `15:00 开始 · 还有 28 分钟` | —（GONE） | 下一个 HH:MM 标题 / 截至 + 相对时间 |
| 倒计时 4×2 | 纪念日名（≤24 字，省略号截断） | 还有 N 天 / 就是今天 | `2026-11-16 · 每年` | —（GONE） | 截至 + 相对时间 |

被解析但**未上卡**的字段（4×2 放不下，不是漏读）：
`billing.topAcct`（用 `accounts` 替代）、`today` 无、`routine.current/next.habit`、
`countdown.diff` / `originDate`、`envelope.time`。

尺寸换算用官方 `70dp × n − 30dp`：4 列 = 250dp，2 行 = 110dp（任务书里提到的 110dp 正是 2 行的值），
3 行 = 180dp。若真机上 4 列在本机 Launcher 里偏窄，改 `minWidth` 即可，不影响布局。

---

## 11. 第一次装到手机上（2026-11-04 补：wrapper 已补全）

项目原本缺 Gradle wrapper 的三个启动件（`gradlew` / `gradlew.bat` / `gradle/wrapper/gradle-wrapper.jar`），
缺了会在 Android Studio 第一次 Sync 时报 `Could not find or load main class org.gradle.wrapper.GradleWrapperMain`。
**现在这三个都已补齐**，`gradle-wrapper.jar` 取自 Gradle 8.7 官方发行包，版本与 `distributionUrl` 一致。

`distributionUrl` 已指向腾讯云镜像（官方源国内实测 ~0.5 KB/s，130 MB 要跑几小时；镜像实测 10 MB/s）。
想换回官方，改 `gradle/wrapper/gradle-wrapper.properties` 里那一行即可。

### 步骤

1. 装 [Android Studio](https://developer.android.com/studio)（约 1.2 GB，安装时选 Standard，会一并装 SDK）
2. `File → Open` → 选 `native/android` 目录（**不是**仓库根目录）
3. 等右下角 Gradle Sync 跑完（首次会下载 Gradle 8.7，约 130 MB）
4. 手机：设置 → 关于手机 → 连点版本号 7 次开启开发者选项 → 开发者选项 → 打开「USB 调试」
5. USB 连电脑，手机弹「允许 USB 调试」→ 允许
6. 工具栏设备下拉里选中你的手机 → 点绿色 ▶ Run
7. 首次运行后回到桌面，长按空白处 → 窗口小工具 → 找到「工作生活台 · 今日」

### 如果白屏

第一嫌疑是**缺 INTERNET 权限**：`https://appassets.androidplatform.net` 本是本地拦截，理论上不需要网络，
但部分 WebView 版本会直接拒。在 `AndroidManifest.xml` 的 `<application>` 前加一行：

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

第二嫌疑是页面没同步：跑一次 `bash native/sync-page.sh`，确认 `app/src/main/assets/index.html` 存在且 >400KB。

### 数据提醒

A-F03（localStorage 原生镜像）本轮**未实现**。数据只存在 WebView 自己的存储里，卸载重装 / 清应用数据 / 换机都会丢。
装之前先在网页版导出一份 JSON 备份。
