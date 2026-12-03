# native —— 桌面小组件的两端原生壳

> ⚠️ **v105 变更**：记账 / 作息 / 倒数纪念日 三张卡随对应模块删除（v94 / v97 / v100），外壳只剩「今日」一张。
> 下文凡称「四张卡 / 四卡」处均为历史描述，实际注册以 `AndroidManifest.xml` 与 `form_config.json` 为准，
> 由 `tools/check-native.mjs` 对账（快照生产者键 ↔ 原生注册表 ↔ 卡片源文件）。

这个目录是《工作生活台》的**原生外壳**，唯一目的：让桌面上能看到带数据的卡片。

页面侧（`工作生活台.html` v74）已经把快照协议做完了，协议文档在
[`../docs/ARCH-Widget-Bridge.md`](../docs/ARCH-Widget-Bridge.md)。**本目录只实现协议的另一半**。

```
页面(算好快照) ──WBWidget.publish(json)──▶ 原生壳(落盘 + 刷卡片) ──▶ 桌面卡片
     已实现(v74)                              本目录                        只读投影
```

## 为什么必须这样分工

卡片由**原生**渲染，跑在 Launcher 进程里，读不到 WebView 的运行时数据；WebView 在 App 未打开时根本不存在。
所以数据只能**单向**从页面推到原生。纯网页 / PWA 做不到带数据的桌面卡片——这不是实现取舍，是平台没给 Web 这个 API。

## 目录

```
native/
├── sync-page.sh          ← 构建前必跑：把唯一产品文件同步进两端资源目录
├── android/              Kotlin + WebView + 4 个 AppWidget
│   ├── app/src/main/assets/index.html        由 sync-page.sh 生成，不进库
│   └── README-android.md                      构建 / 验收 / 待确认
└── harmony/              ArkTS + Web 组件 + 4 个服务卡片
    ├── entry/src/main/resources/rawfile/index.html   由 sync-page.sh 生成，不进库
    └── README-harmony.md                             构建 / 验收 / 待确认
```

## 构建前必做

```bash
bash native/sync-page.sh
```

它做三件事：校验源文件存在且 >400KB、校验页面里仍有 `WBWidget` 协议串、把同一份 HTML **逐字节**复制进
`android/.../assets/index.html` 与 `harmony/.../rawfile/index.html`，最后比对三份 md5 必须一致。

**为什么不让 HTML 进仓库**：一旦仓库里存副本，改完页面忘了同步，就会出现「本地改了、App 里还是旧版」——
而且两端各有一份，能错两次。

## 构建

| 端 | 步骤 |
|---|---|
| Android | Android Studio 打开 `native/android` → 真机运行（minSdk 26 / targetSdk 34） |
| 鸿蒙 | DevEco Studio 打开 `native/harmony` → 真机运行 → 桌面长按 → 窗口小工具 → 添加 |

Android 侧的 Gradle wrapper 三件套（`gradlew` / `gradlew.bat` / `gradle/wrapper/gradle-wrapper.jar`）已补齐，
`distributionUrl` 指向腾讯云镜像（官方源国内 ~0.5 KB/s，镜像实测 10 MB/s）。缺了这三件会在首次 Sync 报
`Could not find or load main class org.gradle.wrapper.GradleWrapperMain`。

**行尾例外**：仓库源码统一 LF，唯 `native/android/gradlew.bat` 用 CRLF —— cmd.exe 对 LF 批处理有兼容风险，
这份文件只在 Windows 上跑，按平台惯例走。

## 本轮做了什么（A 阶段：把链路跑通）

- 两端各 1 张卡：**今日**（v105 起；记账 / 作息 / 倒数随模块删除）
- 桥：`WBWidget.publish(json)`，先 `WBWidget` 再 `AndroidWidget`/`HarmonyWidget` 的兼容查找在页面侧，壳只需注入 `WBWidget`
- 快照落盘：Android `SharedPreferences("wb_widget")`、鸿蒙 `preferences("wb_widget")`；**不碰页面 localStorage**（原生读不到，且会造第二真相源）
- 过期降级（协议 §6）与倒计时只翻一跳（协议 §5）**两端各实现一次、结论必须一致**

## 本轮没做（别当 bug）

| 项 | 说明 |
|---|---|
| 卡片点击打开 App | 协议 §9.1。**鸿蒙侧刻意没加**：卡片跳转要 `postCardAction`，无法在本机编译验证，写错会让卡片编不过。真机验过卡片能显示后，在每个卡片的 `Column` 上加 `.onClick(() => postCardAction(this, { action:'router', abilityName:'EntryAbility', params:{ page:'billing' } }))` 即可；Android 侧已实现（PendingIntent + 页 id） |
| 通知、后台常驻、开机自启 | PRD 明确排除 |
| localStorage 原生镜像、SAF 导入导出、通知 | 见两端 README 的「未实现」表，属后续阶段 |
| 更多卡型（四象限 / 我的一月 / 事项列表 / 喝水 / 课程表） | 需要页面先加字段或加数据集，属下一轮 |

## 协议歧义的裁决（本轮由主理人拍板，两端已统一）

| # | 歧义 | 裁决 |
|---|---|---|
| 1 | 无快照文案两端不一致 | 统一「暂无数据 · 打开 App 同步一次」 |
| 2 | `routine.next.inMin` 的时间基准 | **只在 `date === 本机今天` 时显示**；跨天后一律不显示（它是相对推送那一刻算的，隔夜必错） |
| 3 | 记账卡标题的月份 | 跨天时**标题不带月份**，否则会出现「记账 · 2026-10 …… 截至 11-03」 |
| 4 | `state=running` 但 `current` 为空 | 合法（跨天降级必然造出）。按 `next` 渲染；`next` 也空 → 「今天的时段已结束」/「今天没有作息安排」 |
| 5 | `countdown.diff` 用途 | 不上卡。隔夜就错，真值只由本机今天重算 |
| 6 | 2KB/8KB 单位 | UTF-8 字节数（不是字符数） |
| 7 | `date` 在未来 | 按有符号天数判：>7 天才算 stale，否则只加「截至」角标 |
| 8 | 单卡缺字段 | **整包拒收**并保留上一包（不半渲染），避免出现一半新一半旧 |
| 9 | `after` 在「不重复」时存在 | 不拒收；能翻一跳就翻（拒收会让卡片停在旧数据） |

## 真机验收清单（两端共用，逐条勾）

- [ ] 添加「今日」卡：桌面长按 → 窗口小工具 → 能找到并放下
- [ ] 冷启动 App 后**立刻**切桌面：卡片已有数据（不是要等第二次改数据）
- [ ] 在 App 里记一笔 → 切桌面：记账卡数字在 1 秒内变（记录刷新延迟）
- [ ] 杀掉 App 进程：卡片仍显示上次内容（不是空白）
- [ ] 改手机日期 +1 天：作息卡不再显示「进行中」，记账卡出现「截至 M-D」
- [ ] 改手机日期 +8 天：卡片显示「数据已过期 · 打开 App 刷新」
- [ ] 倒计时卡改日期跨过目标日：只跳一次到 `after`，不连续递减
- [ ] 时区改成 UTC+0 / 切换 12 小时制：日期与时间不错位
- [ ] 飞行模式冷启动：页面仍能打开（本地资源，不走网络）
- [ ] 重启手机：卡片自动恢复（`onUpdate` 读到落盘快照）

## 一致性纪律（给下一个改这里的人）

两端各有一份降级逻辑，**任何一处改动必须同时改另一处**，否则同一份快照在安卓和鸿蒙上会显示不同结论——
这种不一致在真机上极难发现，因为两台设备不会并排给你看。

改动后请对着本文件「协议歧义的裁决」表逐条自查。
