# Android 版开发需求文档

| 项 | 内容 |
|---|---|
| 应用 | 《工作生活台》Android 版 |
| 形态 | 极简 Kotlin 外壳 + `WebView` 加载同一份 `工作生活台.html` |
| 分发 | **仅 GitHub Releases 提供 APK**，不上任何应用市场 |
| 文档状态 | 草案，待评审；**暂不开工** |
| 编写日期 | 2026-10-30 |
| 关联文档 | `PRD-Windows.md`、`PRD-HarmonyOS.md`、`BUILD-CHECKLIST.md` |

---

## 一、背景与目标

手机端现在只能用浏览器打开线上地址。做成 APK 后，桌面有图标、数据不依赖浏览器缓存、可离线、导出不再受浏览器限制。

**成功判据**：

1. 安装 APK → 桌面图标 → 冷启动 2 秒内出界面
2. 飞行模式下全部功能可用（本版本不联网）
3. 录入 → 从最近任务划掉 → 重开，数据还在
4. 导出 JSON 能存到「下载」目录，导入能读回来且数据一致
5. 返回键逐级回退：弹窗 → 详情 → 抽屉 → 退出

---

## 二、⚠️ 必须先知道的一个事实

**现有的「降级路径」在移动端是失效的，不是"体验差一点"。**

| 现有实现 | 桌面浏览器 | Android WebView |
|---|---|---|
| `exportJSON()`：`<a download>` + `URL.createObjectURL(blob)` | 正常下载 | **点了完全没反应**。`blob:` 不会被 `DownloadListener` 接管，必须注入 JS 把 blob 读成 base64 再交给原生 |
| `importJSON()`：`<input type=file>` | 正常弹选择器 | **点了完全没反应**。必须由壳实现 `WebChromeClient.onShowFileChooser()`，否则连选择器都不弹 |

而且 `connectNewFile()` / `openExistingFile()` 在 `HAS_FS` 为假时会 toast「当前浏览器不支持…**请用 Edge 或 Chrome 打开**」——在原生 App 里弹出这句话等于自曝破绽。

结论：**Android 版的文件能力必须原生实现，不能指望现有兜底**。同时设置页那 5 个按钮要按渠道裁剪：

| 按钮 | Android 处置 |
|---|---|
| 连接数据文件 | **隐藏**（桌面专有，File System Access API） |
| 打开已有文件 | **隐藏**（同上） |
| 另存为备份 | 隐藏，功能并入「导出 JSON」 |
| 导出 JSON | 保留，走原生桥 |
| 导入 JSON | 保留，走原生桥 |

---

## 三、范围

### 包含

- WebView 容器与本地资源加载
- 数据持久化（含原生侧兜底）
- JSON 导出 / 导入（走系统文件选择器 SAF）
- 返回键接管
- 安全区与键盘避让
- 番茄钟 / 作息本地通知
- **桌面小组件（只读快照）**：按 `docs/ARCH-Widget-Bridge.md` 的 `WBWidget.publish(json)` 契约接收页面推送，原生渲染卡片（记账-极简 / 今日 / 作息 / 倒计时）
- 应用信息（版本 / 许可 / 隐私说明）
- 签名与 APK 打包

### 不包含

- 任何应用市场上架
- 云同步、登录（发行版剥离）
- 后台常驻服务（**桌面小组件不在排除项内**：2026-11-04 用户确认要做，页面侧协议已落地，见 `ARCH-Widget-Bridge.md`）
- 平板 / 折叠屏专属布局（沿用同一套响应式）
- 历史数据迁移（不承担任何兼容义务）

---

## 四、功能需求

| 编号 | 需求 | 优先级 | 验收标准 |
|---|---|---|---|
| A-F01 | 用 `WebViewAssetLoader` 提供本地资源 | P0 | 页面 origin 为 `https://appassets.androidplatform.net`，**不是 `file://`**。`file://` 的 origin 是 null，会让 secure context 相关能力全部失效 |
| A-F02 | WebSettings 正确配置 | P0 | `javaScriptEnabled=true`；**`domStorageEnabled=true`**（漏了 localStorage 静默失效）；`databaseEnabled=true`；`allowFileAccess=false`（走 asset loader 后不需要文件访问） |
| A-F03 | 数据落到原生存储 | P0 | 页面写入 localStorage 的同时镜像到 SharedPreferences 或私有目录文件；启动时若 localStorage 为空则从镜像恢复 |
| A-F04 | 导出 JSON | P0 | 走 SAF `ACTION_CREATE_DOCUMENT`；内容由页面生成后经桥传出；默认名 `工作生活台-YYYY-MM-DD.json`；用户取消不报错 |
| A-F05 | 导入 JSON | P0 | 走 SAF `ACTION_OPEN_DOCUMENT`；只接受 `.json` 与 `text/*`；解析失败提示「文件格式不对」且**不清空现有数据** |
| A-F06 | 返回键接管 | P0 | 先问页面「当前能否回退」，能则让页面退一级；不能才退出应用。**不允许一按就退** |
| A-F07 | 安全区适配 | P0 | 状态栏/导航栏/挖孔区不遮挡内容；`edge-to-edge` 下顶栏不被状态栏压住 |
| A-F08 | 键盘避让 | P0 | 输入框聚焦时不被键盘遮挡；`windowSoftInputMode=adjustResize` |
| A-F09 | 本地通知 | P1 | 番茄钟结束、作息到点触发；Android 13+ 需申请 `POST_NOTIFICATIONS`；**精确闹钟不要用 `AlarmManager`**（Android 12+ 受限），用 WorkManager 或前台服务 |
| A-F10 | 长按与选择行为 | P1 | 正文长按不弹系统菜单、不出现选中蓝块；输入区域正常 |
| A-F11 | 系统栏配色 | P1 | 应用固定深色，状态栏与导航栏图标用浅色，不能浅色栏压深色页面 |
| A-F12 | 数据文件按钮裁剪 | P0 | 见第二节表格：两个桌面专有按钮必须隐藏 |
| A-F13 | 应用信息页 | P1 | 版本、渠道「Android」、许可、隐私说明（数据全本地） |
| A-F14 | 玻璃效果降级 | P0 | `backdrop-filter` 不可用时卡片必须有实色底，不能透明叠字 |
| A-F15 | 字体 | P2 | 现有栈落到 Android 会命中 `Roboto` → 中文回落思源/Noto，字形可接受；确认无方块字 |

---

## 五、非功能需求

| 项 | 指标 |
|---|---|
| APK 体积 | ≤ 6 MB（不含原生库，纯 Kotlin + WebView） |
| minSdk / targetSdk | 26（Android 8）/ 34 |
| 冷启动 | ≤ 2 s（中端机） |
| 常驻内存 | ≤ 250 MB |
| 权限 | 通知（可选）；**是否要 INTERNET 待实测** —— asset loader 是本地拦截，理论上不需要；但部分 WebView 版本加载 `https` scheme 会要求该权限，实测后再定，能不申请就不申请 |
| 离线 | 100% |
| 数据位置 | 应用私有目录，卸载即删（须在应用信息里写明） |

---

## 六、签名与分发

- 自建 keystore（`keytool -genkeypair`），启用 V2/V3 签名
- ⚠️ **keystore 与密码必须备份**：丢了就无法覆盖安装升级，只能让用户卸载重装（等于丢数据）
- 产物：`工作生活台-<版本>-android.apk`，挂 GitHub Releases
- 不产出 AAB（那是商店用的，侧载场景 APK 更直接）
- 建议在 Release 说明里附 `SHA256` 校验值，方便用户核对

---

## 七、验收环境

- Android 真机至少一台（Android 12+）
- 模拟器一台（Android 14，用于快速验布局）
- 飞行模式
- 杀进程重启、系统重启后各验一次数据
- 系统深色/浅色模式下确认应用仍为深色且系统栏不打架

---

## 八、三选一路线（本 PRD 按 A 撰写）

| 方案 | 体积 | 与 Windows 共用 | 代价 |
|---|---|---|---|
| **A. 极简 Kotlin + WebView**（本 PRD 采用） | ~2–6 MB | 只共用 HTML | 桥要自己写（约 5 个方法），但无框架版本包袱 |
| B. Tauri 2 移动端 | 较大 | **共用 Rust 壳代码**，Windows/Android 一套壳 | Android 侧要 NDK + Rust 交叉编译，构建链最重 |
| C. Capacitor | 中 | 不共用 | 引入 npm 依赖链，与"零依赖单文件"的调性冲突，插件多为社区维护 |

选 A 的理由：这个应用只需要 5–7 个桥方法（读写文件、存取值、外链、能否回退、通知），框架带来的收益小于它带来的构建复杂度。若后续三端壳的重复代码变多，再考虑把 Windows 与 Android 合并到 Tauri。

---

## 九、风险

| 风险 | 影响 | 处置 |
|---|---|---|
| `blob:` 导出在 WebView 失效 | 用户以为导出成功但文件没生成 | A-F04 走桥，且导出后要 toast 真实路径 |
| 忘记 `domStorageEnabled` | 数据存了但重开就丢，且不报错 | A-F02 列为 P0，验收时杀进程验证 |
| 各厂商 ROM 清理 WebView 数据 | 数据丢失 | A-F03 原生镜像兜底 |
| 精确闹钟权限收紧 | 番茄钟提醒不准时 | 用 WorkManager 近似调度，并在 UI 说明「误差约 1 分钟内」 |
| keystore 丢失 | 无法升级覆盖 | 备份到至少两处 |
| 厂商 ROM 后台限制 | 通知收不到 | 引导用户加白名单；不作为 P0 |
