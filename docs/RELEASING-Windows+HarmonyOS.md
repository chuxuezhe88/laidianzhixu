# 三端发布总体方案（选型 / 结构 / 顺序）

> **文件名保留历史命名，实际已覆盖 Windows + Android + 鸿蒙三端。**
> 已定约束：**只做开源发布（GitHub Releases），不上任何应用市场**。
> 详细需求见 `PRD-Windows.md` / `PRD-Android.md` / `PRD-HarmonyOS.md`；分工见 `BUILD-CHECKLIST.md`。

---

## 一、核心事实：三端都需要"一个合法 origin"

现有页面在浏览器里跑在 https 上，`origin` 正常。打包后如果直接读本地文件，`origin` 会变成 `null`，降级为纯本地（云同步本就剥离，影响可控），但 **secure context 相关的 API 会跟着失效**。三端各有解法：

| 平台 | 加载方式 | 得到的 origin |
|---|---|---|
| Windows（Tauri 2） | `frontendDist` 交给内置资源协议 | `http://tauri.localhost`（localhost 视为可信） |
| Android | `WebViewAssetLoader` | `https://appassets.androidplatform.net`（真 https） |
| 鸿蒙 | `Web(src: $rawfile(...))` | `resource://rawfile`（**是否 secure context 待真机确认**） |

⚠️ Android 千万不要用 `loadUrl("file:///android_asset/index.html")` —— 那样就退回 origin=null，且 `fetch`、`crypto.subtle` 等会受限。

---

## 二、三端都是"薄壳 + 同一份 HTML"

```
app/工作生活台.html  ← 唯一源码
        │
        ├─ dist/web/      网页版（云同步开，现状）
        └─ dist/release/  发行版（CLOUD_ENABLED=false）
                │
        ┌───────┴────────┬──────────────┐
   Windows(Tauri)   Android(Kotlin)  鸿蒙(ArkTS)
```

壳只负责七件事，剩下的全在页面里：**读写文本文件、存取值、打开外链、能否回退、发通知、窗口/安全区、版本渠道**。这就是 `BUILD-CHECKLIST.md` 里 A22「桥协议契约表」要一次定死三端共用的原因。

---

## 三、路线选择

### Windows：Tauri 2

- 安装包 5–10 MB，WebView2 系统自带
- origin 天然合法（见第一节）
- 有官方 `dialog / fs / single-instance / updater / opener` 插件
- 代价：需要 Rust + MSVC 工具链

不选 Electron：包大 10 倍，且默认 `file://` 还得自己注册协议才能拿到合法 origin。

### Android：极简 Kotlin + WebView（备选 Tauri 2 移动端）

| 方案 | 体积 | 与 Windows 共用 | 代价 |
|---|---|---|---|
| **极简 Kotlin**（建议） | ~2–6 MB | 只共用 HTML | 桥自己写（约 7 个方法） |
| Tauri 2 移动端 | 较大 | 共用 Rust 壳 | 要 NDK + Rust 交叉编译，构建链最重 |
| Capacitor | 中 | 不共用 | 引入 npm 依赖链，与"零依赖单文件"调性冲突 |

理由：桥方法只有 7 个，框架带来的收益小于它的构建复杂度。若三端壳的重复代码后来变多，再考虑把 Windows 与 Android 合并到 Tauri。

⚠️ **Android 有一个必须知道的坑**：现有导出的兜底是 `<a download>` + `blob:`，导入的兜底是 `<input type=file>` —— 这两条在 Android WebView 里**点了完全没反应且不报错**。必须由壳实现（`onShowFileChooser` + 把 blob 转 base64 交给原生），没有别的办法。详见 `PRD-Android.md` 第二节。

### 鸿蒙：ArkTS + Web 组件

- 唯一现实路径（NEXT 不跑 APK，也不用重写成 ArkTS 原生）
- 必须显式开 `domStorageAccess(true)`，否则 localStorage 静默失效
- 返回键、安全区、文件选择器都要壳侧接管

---

## 四、仓库结构

```
/
├── app/工作生活台.html              ← 唯一源码
├── scripts/build.js                 ← 出四份产物 + 拷进三个壳
├── dist/                            ← git 忽略
├── shells/
│   ├── windows-tauri/               Cargo.toml · tauri.conf.json · src/main.rs · icons/
│   ├── android/                     MainActivity.kt · WebAppInterface.kt · AndroidManifest.xml · build.gradle.kts
│   └── harmony/                     EntryAbility.ets · Index.ets · module.json5 · build-profile.json5
├── docs/                            PRD ×3 · 本方案 · 清单
├── .github/workflows/build-windows.yml
├── LICENSE · README.md · CHANGELOG.md
```

`build.js` 只做四件事：读源码 → 出 `dist/web`（原样）→ 出 `dist/release`（`CLOUD_ENABLED` 改 false）→ 拷进三个壳的资源目录。**不压缩、不转译** —— 纯 ES5 单文件，压缩只会让问题难查。

---

## 五、关于云同步

现状 `CLOUD_CFG` 里是**你自己的** `resourceId` 与 `publishableKey`。开源分发意味着任何人装上都会写进你的云表、吃你的配额。

处置：发行版一律 `CLOUD_ENABLED=false`，设置页同步卡整块换成「本版本为本地版：数据只保存在本机」。你自己用的网页版保持开启。

⚠️ 不能用"清空 resourceId"实现 —— 那样设置页会留一句「云服务尚未开通」加一个点了没用的「重新检测」按钮，等于给用户挖坑。

---

## 六、签名：去掉的是"审核"，不是"签名"

| 平台 | 上架才要的 | 不上架仍然要的 |
|---|---|---|
| Windows | MS Store 账号、MSIX | 无强制；不签则 SmartScreen 警告一次 |
| Android | 商店账号、AAB | **自建 keystore 必须**（否则每次更新都是新应用，用户数据全丢） |
| 鸿蒙 | AGC 审核、软著/版权证明 | **华为开发者账号必须**：调试签名绑设备 UDID，release 证书也只能在 AGC 生成 |

鸿蒙这条最容易被低估：**不上架也躲不开账号**，而且调试签名的 hap 只能装在自己登记过 UDID 的设备上，给别人装必须有 release 签名。

---

## 七、落地顺序（每步可独立验证）

1. **应用侧收口**：`CLOUD_ENABLED` / `APP_VERSION` / 外链出口 / 桥钩子 / 移动端按钮裁剪 / 玻璃兜底 → 跑 35 套件 + 全部变异，网页版零回归
2. **构建脚本**：出 `dist/web` 与 `dist/release`，验证 release 里云同步整块消失、其余一字未变
3. **Windows 壳**：Rust + MSVC → Tauri 工程 → 插件 → 本机跑通「另存/打开/外链/持久化」→ 安装包
4. **Android 壳**：Android Studio → 桥实现 → 模拟器验证导入导出 → keystore → release APK
5. **鸿蒙壳**：DevEco → Web 四开关 + 桥 → 模拟器 → release hap（需签名材料）
6. **发布**：GitHub Actions 出 Windows 包；Android / 鸿蒙先本地打包上传

---

## 八、必须实机验证的未知项

| 项 | 为什么要验 | 影响 |
|---|---|---|
| 鸿蒙 `backdrop-filter` 是否支持 | 流光玻璃的核心，不支持会糊成一片 | 必须有不透明兜底（已写进 PRD 的 P0） |
| 鸿蒙 `rawfile` 是否 secure context | 影响 `crypto.subtle` 等 | 本版本无云同步，影响可控 |
| Android `blob:` 导出桥是否真落盘 | 最容易被"看起来成功"骗过 | 验收要查文件是否真在下载目录 |
| 三端 localStorage 容量与清理策略 | 数据文件可能到几 MB | 移动端必须有原生镜像兜底 |
| 番茄钟通知在后台的准时性 | Android 精确闹钟受限、鸿蒙后台限制 | 需在 UI 说明误差范围 |
