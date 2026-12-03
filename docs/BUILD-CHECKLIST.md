# 三端发布 · 可执行性清单

> 覆盖 **Windows / Android / 鸿蒙** 三端，**只做开源发布（GitHub Releases），不上任何应用市场**。
> 编写日期 2026-10-30。状态：**全部未开工**（用户要求先完善功能设计）。
> 关联：`PRD-Windows.md`、`PRD-Android.md`、`PRD-HarmonyOS.md`

---

## 零、本机环境实测

| 依赖 | 状态 | 影响 |
|---|---|---|
| Node / npm | ✅ v22.22.2 / 10.9.7 | 构建脚本可用 |
| WebView2 运行时 | ✅ 已存在 | Windows 版运行前提满足 |
| 无头 Edge（回归用） | ✅ | 35 套件 + 全部变异文件可跑 |
| Rust + MSVC | ❌ 未安装 | Windows 壳编译 |
| JDK / Android Studio / SDK | ❌ 未安装 | Android 壳编译 |
| DevEco Studio + HarmonyOS SDK | ❌ 未安装 | 鸿蒙壳编译（需华为账号登录拉 SDK） |
| 三端真机 | ❌ 无 | 移动端行为验证 |
| 代码签名证书 / keystore / 鸿蒙签名材料 | ❌ 均无 | 见第三节 |

---

## 一、不上架 ≠ 不需要签名（先纠正一个容易误判的预期）

| 平台 | 上架才需要的 | **不上架也仍然需要** |
|---|---|---|
| Windows | Microsoft Store 账号、MSIX 包 | 无强制；但不签名会有 SmartScreen「未知发布者」警告 |
| Android | 商店开发者账号、AAB、截图规范 | **必须自建 keystore**（否则每次更新都是新应用，用户数据全丢） |
| 鸿蒙 | AGC 上架审核、软著/版权证明 | **仍需华为开发者账号**：调试签名要绑定设备 UDID，release 证书与 profile 也只在 AGC 后台生成 |

也就是说：**移除的是"审核与素材"这一层，签名这一层一个都省不掉**。鸿蒙尤其要提前办账号，否则连自己手机上装都装不了。

---

## 二、A 类 · 这台电脑现在就能执行（不装任何新东西）

### A1. 应用侧改造（改 `工作生活台.html`，改完跑全量回归）

| 编号 | 事项 | 产出 | 复杂度 |
|---|---|---|---|
| A01 | `CLOUD_ENABLED` 常量 + `syncConfigured()` 接线；发行版把同步卡整块换成「本地版」说明 | 一行开关 + 一处分支 | S |
| A02 | `APP_VERSION` 常量 + 设置页「关于」卡（版本 / 渠道 / 许可），渠道支持 `web/windows/android/harmony` 四值 | 1 张卡 | S |
| A03 | 外链统一走 `openExternal()`（有壳桥则调桥） | 1 函数 + 1 处调用 | S |
| A04 | 暴露 `window.__WB_STORE` 读写钩子（网页版行为不变） | 存取包装 | M |
| A05 | 暴露 `window.__WB_CAN_BACK()`（弹窗/详情/抽屉是否开着），供三端返回键使用 | 1 函数 | S |
| A06 | 文件读写三级优先：壳桥 > File System Access > 现有兜底 | 改 2 个函数 | M |
| A07 | **设置→数据文件 5 个按钮按渠道裁剪**：移动端隐藏「连接数据文件 / 打开已有文件 / 另存为备份」，只留导出与导入 | 1 处条件渲染 | S |
| A08 | 字体栈加 `HarmonyOS Sans`；确认 Android 下中文不回落到方块 | 1 行 | S |
| A09 | 玻璃皮肤实色兜底：`@supports not (backdrop-filter: blur(1px))` 时不透明卡片底 | CSS 一段 | S |
| A10 | 底部安全区 `env(safe-area-inset-bottom)` + 键盘避让 | CSS 一段 | S |
| A11 | 发行版首启是否播种示例数据（**待拍板**） | 按渠道分支 | S |

> 改完必须跑：`data.js` + 35 个 runner + 全部变异（静态 22 / 动态 21），确认 51 视图零回归。这是唯一能在本机完成的真验证。

### A2. 仓库与构建

| 编号 | 事项 | 产出 | 复杂度 |
|---|---|---|---|
| A12 | 建目录 `app/ scripts/ shells/{windows-tauri,android,harmony} docs/` | 目录树 | S |
| A13 | `scripts/build.js`：产出四份产物 `dist/{web,release}`，并把 `release` 拷进三个壳工程 | 1 脚本 | M |
| A14 | `README.md`（安装、离线、数据位置、导出导入、SHA256 校验说明） | 1 份 | S |
| A15 | `.gitignore`（`dist/ node_modules/ target/ oh_modules/ .gradle/ build/ *.keystore *.p12 *.cer *.p7b`） | 1 份 | S |
| A16 | Windows 图标：1024 源图 → 16–256 `.ico` | 图标 | S |
| A17 | Android 自适应图标：前景 / 背景 / 单色三层 1024 | 图标 | S |
| A18 | 鸿蒙分层图标：前景 + 背景 1024 | 图标 | S |
| A19 | GitHub Actions `build-windows.yml` | 1 workflow | M |
| A20 | 隐私政策草案（数据全本地、卸载即删、不联网） | 1 份 | S |
| A21 | `CHANGELOG.md` | 1 份 | S |
| A22 | **三端共用桥协议契约表**（方法名 / 入参 / 返回 / 错误码） | 1 份 | S |
| A22.b | **小组件快照协议**（`WBWidget.publish(json)` + 四卡字段 + 跨零点规则 + 降级矩阵）→ 已产出：`ARCH-Widget-Bridge.md`；页面侧已实现并测过（`_qa/v74.js` 34 条 + `mut34`/`mut34_dyn` 14 条变异） | 1 份 | ✅ 完成 |

### A3. 三个壳的骨架代码（写文件可以，编译不行）

| 编号 | 事项 | 产出 | 复杂度 |
|---|---|---|---|
| A23 | Tauri 骨架：`Cargo.toml`、`tauri.conf.json`（1440×940 / min 900×620 / 深色 / 标识）、`main.rs`、`capabilities/` | 一套 | M |
| A24 | Android 骨架：`MainActivity.kt`（WebViewAssetLoader）、`WebAppInterface.kt`（`@JavascriptInterface`）、`AndroidManifest.xml`、`build.gradle.kts` | 一套 | M |
| A25 | 鸿蒙骨架：`EntryAbility.ets`、`Index.ets`（Web 四开关 + `javaScriptProxy`）、`module.json5`、`build-profile.json5` | 一套 | M |

---

## 三、B 类 · 本机装完工具后能执行

### B1. Windows（Tauri 2）

| 编号 | 事项 | 前置 | 复杂度 |
|---|---|---|---|
| B01 | 装 Rust 工具链（rustup） | 网络 | S |
| B02 | 装 VS 2022 生成工具 + C++ 负载 | 网络 | M |
| B03 | 装 Tauri CLI | B01 | S |
| B04 | 首次 `tauri build` | B01–B03 | L（首编很慢） |
| B05 | 接插件 `dialog / fs / single-instance / updater / opener` | B04 | M |
| B06 | 打 NSIS `.exe` + `.msi`，本机装→用→卸→重装 | B05 | M |
| B07 | `tauri icon` 接入图标 | A16 | S |
| B08 | 生成更新器密钥对（公钥进配置，私钥入 Secrets） | B05 | S |

> ⚠️ `src-tauri/tauri.conf.json` **必须**含 `app.windows[0].dragDropEnabled = false`。
> Tauri 2 默认 `true`，会让页内 HTML5 拖拽（列面板拖动排序）在 Windows 上只收到 `dragstart`，**不报错、只是没反应**。
> 这不是优化项，是功能项；详见 `Windows端设计方案.md` §10-A1。

### B2. Android（极简 Kotlin + WebView）

| 编号 | 事项 | 前置 | 复杂度 |
|---|---|---|---|
| B09 | 装 JDK 17 + Android Studio + SDK（**纯 Kotlin 不需要 NDK**） | 网络 | M |
| B10 | 编译 debug APK，装进模拟器跑起来 | B09 | M |
| B11 | 实现桥：导出 / 导入 / 外链 / 存取值 / 能否回退 / 通知 | A24 | L |
| B12 | 模拟器验证导入导出（**重点验 blob 导出是否真的落盘**） | B11 | M |
| B13 | `keytool` 生成 release keystore | B09 | S |
| B14 | 打 release APK（V2/V3 签名）+ 计算 SHA256 | B13 | M |

### B3. 鸿蒙（ArkTS + Web 组件）

| 编号 | 事项 | 前置 | 复杂度 |
|---|---|---|---|
| B15 | 装 DevEco Studio + 下载 HarmonyOS SDK | **华为账号登录** | M（下载量大） |
| B16 | 建空工程跑 Hello World 到模拟器 | B15 | M |
| B17 | 写壳：Web 四开关 + `WB` 桥 + 返回键 + 安全区 | A25 | L |
| B18 | 模拟器验证加载与布局（真机行为不可信） | B17 | M |
| B19 | 本地 hvigor 打 release `.hap` | B17 + C06 | M |

---

## 四、C 类 · 这台电脑上做不了

| 编号 | 事项 | 为什么做不了 | 谁做 |
|---|---|---|---|
| C01 | 定 LICENSE（MIT / Apache-2.0 / 不开源） | 决策，不是技术活 | 你 |
| C02 | 定应用标识 `com.<谁>.worklife`（三端统一） | **发布后不可改**，改了数据目录就变 | 你 |
| C03 | 定发行版首启是否播种示例 | 影响 A11 与 release 产物，不定就要返工 | 你 |
| C04 | 定图标视觉风格 | 定完我能出三端全套 | 你 |
| C05 | 注册华为开发者账号 + 实名 | 外部平台，需身份证/人脸；**鸿蒙签名绕不开** | 你 |
| C06 | 生成鸿蒙 release 签名材料 `.p12/.cer/.p7b` | 需 C05 在 AGC 后台申请 | 你 |
| C07 | 鸿蒙真机验证（Web 组件/通知/输入法/返回键） | 无真机；模拟器不可替代 | 你 |
| C08 | Android 真机验证（侧载/通知/输入法/厂商 ROM） | 无真机 | 你 |
| C09 | Android keystore 异地备份 | 丢失即无法升级覆盖，需你保管在密码库/离线介质 | 你 |
| C10 | Windows 10 22H2 兼容测试 | 本机是 Win11，需另一台机或虚拟机 | 你 |
| C11 | 建 GitHub 仓库、配 Secrets、发 Release | 需你的账号与权限 | 你（我给命令与配置） |
| C12 | 买 Windows 代码签名证书（**可选**） | 外部交易；不买则接受 SmartScreen 警告 | 你 |
| C13 | 隐私政策最终口径确认 | 涉及个人信息表述 | 你 |
| C14 | 各端截图素材 | 需真机截图 | 你提供 / 我排版 |

---

## 五、阻塞关系

```
A01–A11（应用改造） ─→ A13（构建脚本） ─┬─→ A23 → B01/B02 → B04 → B06（Windows 安装包）
                                        ├─→ A24 → B09 → B10 → B11 → B14（Android APK）
                                        └─→ A25 → B15 → B17 → B19（鸿蒙 hap，需 C06 签名）

A07（按钮裁剪） 必须与 A06（文件桥）同批做，否则移动端会露出「请用 Edge 或 Chrome」
A11（首启播种） 必须先拍板，否则 A13 的产物要重打
C02（应用标识） 必须先定，否则数据目录返工
```

---

## 六、待拍板（6 项）

| # | 决策 | 卡住什么 |
|---|---|---|
| 1 | LICENSE | 仓库能不能给别人用 |
| 2 | 应用标识 `com.<谁>.worklife` | 三端数据目录，**发布后不可改** |
| 3 | 发行版首启是否播种示例 | A11 → A13 → 所有产物 |
| 4 | 图标风格 | A16/A17/A18 |
| 5 | Android 路线确认（极简 Kotlin / Tauri 移动端 / Capacitor） | A24 → B09–B14 全部 |
| 6 | Windows 代码签名证书买不买 | 只影响首次安装的警告，不阻塞 |

---

## 七、统计

| 类别 | 条目 | 能否本机完成 |
|---|---|---|
| A 类（现在就能做） | 25 | ✅ |
| B 类（装工具后能做） | 19 | ✅（B15/B19 需华为账号） |
| C 类（本机做不了） | 14 | ❌ |
| **合计** | **58** | **44 项本机可完成 / 14 项需你或外部平台** |
