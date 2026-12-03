# Windows 端设计方案（Tauri 2）

| 项 | 内容 |
|---|---|
| 应用 | 《来点秩序》Windows 桌面版 |
| 形态 | Tauri 2 外壳 + 现有单文件 HTML（`工作生活台.html`） |
| 文档状态 | **M0 设计定稿 + M0.5 骨架就绪**；待装 Rust 后首次构建 |
| 编写日期 | 2026-11-12（M0）／2026-11-16（M0.5 骨架） |
| 对应版本 | 页面侧 v84（M0）／v86（M0.5） |
| 骨架位置 | `native/windows/`（见该目录 `README.md`） |
| 上游文档 | `PRD-Windows.md`（需求）、`BUILD-CHECKLIST.md`（分工） |
| 下游文档 | `native/windows/README.md`（构建与目录约定） |

>
> **M0.5 骨架落地记录（2026-11-16）**
>
> 环境：Rust **1.100.0**（stable-x86_64-pc-windows-msvc，profile minimal）、VS 2022 Community（含 VC++）、
> Node 22.22.2、WebView2 **157.0.4341.46**、Tauri CLI 2.12.4（npm 版）。
>
> **首次构建已成功**：debug 2m05s / release 2m37s / NSIS 打包约 1 分钟。
> 产物 `src-tauri/target/release/bundle/nsis/来点秩序_0.1.0_x64-setup.exe`（1.28 MB），
> PE 资源里的产品名/版本/版权均正确。
>
> 骨架锁定的六项（改动成本极高）：`identifier=com.xiren.worklife`、落盘根、
> `frontendDist=../dist`（构建时把 `工作生活台.html` 复制为 `index.html`）、
> `dragDropEnabled=false`、桥名 `WBHost`、外链与导出走系统能力。
> 刻意**不锁定**的：插件清单、CSP 细节、NSIS 文案、图标资源、自动更新——这些必须用真包验证。
>
> **三个实测坑**（已写进 `native/windows/README.md` §零）：
> ① `lto = true` + `codegen-units = 1` 会让 rustc 僵死（19 分钟 3.9 秒 CPU）→ 先不开 LTO；
> ② PowerShell `ErrorActionPreference=Stop` 会把 CLI 的正常 stderr 当日志错误终止构建；
> ③ `tauri` 是 `.ps1` 垫片，被执行策略拦 → 调 `tauri.cmd`。
>
> **M1 数据落盘（2026-11-16）**
>
> 目标只有一条：**任何时刻磁盘上都有一份完整可解析的 data.json**。为此做了四件事：
>
> | 措施 | 实现 | 为什么 |
> |---|---|---|
> | 原子写 | 写 `data.json.tmp` → `sync_all()` → 旧主文件改名 `data.bak.json` → `rename(tmp, main)` | 直接往主文件写，断电会留下半个 JSON |
> | 写前备份 | 替换前把主文件改名成 `data.bak.json` | 即使下一步失败，也留着一份完整的旧版 |
> | 拒绝坏数据 | `serde_json::from_str` 校验后才落盘 | 宁可写失败，也不写坏数据 |
> | 每日快照 | `backups/data-YYYYMMDD-<ts>.json`，同日去重，保留 14 份 | 防「改错了想回退三天前」 |
>
> **页面侧接入**（三处，都在同一 IIFE 内）：
> - `hostBridge()`：优先 `window.WBHost`，回退 `window.__TAURI__.core.invoke`
> - `bootWithHost()`：启动前异步问宿主 → 有数据就用宿主 → 再走原 `boot()`
> - `doSave()`：宿主模式下写文件；**写失败必须回退 localStorage**（宁可多一份副本，不可静默丢数据）
>
> **取新原则**：宿主是正式路径；`beforeunload` 会同步落一份带时间戳的 localStorage 应急快照
> （异步写宿主不保证在进程退出前完成）。下次启动时，只有 LS 时间戳明显更新才采纳 LS。
>
> **验证**：Rust 单测 4/4（原子写 / 坏数据拒写 / 快照去重 / 备份回退）+
> `port36` 端到端 5/0（mock `__TAURI__`，验证 `doc_info → doc_read → doc_write` 全链路）+
> `mut36_dyn` 3/3（证明该探针有牙齿）。
>
> **踩到的坑**：把 `boot()` 改成 `boot(src)` 会让所有靠 `'function boot(){'` 字面量注入
> `__qaExpose` 的探针**静默失效**（页面正常渲染，但报告 NO_OUTPUT）。改用全局 `HOST.loaded` 传值。
>
> **M2 外链与导出（2026-11-16）**
>
> 这两条在 WebView2 里同属「点了没反应」类，且导出的失败形态更糟：`<a download>` 被忽略，
> 但页面照样弹「已导出」——**谎报成功**，用户一个字节都没拿到。
>
> | 场景 | 浏览器（现状） | 宿主模式（新增） |
> |---|---|---|
> | 外链 | `<a target="_blank">` 正常 | `onClick` 里 `preventDefault` → `open_url` |
> | 导出 | FSA `showSaveFilePicker` / `a[download]` | `save_text` → 写系统下载目录，**返回真实路径** |
> | 导出失败 | 可能静默 | toast 报原因 + **降级到文本面板**（`openJsonPanel('out')`），不让用户空手而归 |
>
> **Rust 侧三个命令**（不引入插件，零新增依赖）：
> - `open_url(url)` —— 只放行 `http(s)` / `mailto`；页面侧 `safeUrl` 之外再挡一层
> - `save_text(name, content)` —— 同名自动追加 `(2)(3)…`，绝不覆盖已有文件
> - `reveal_path(path)` —— `explorer /select` 定位到文件
>
> **为什么不弹系统对话框**：那要引入 `tauri-plugin-dialog`，多一个依赖与版本面；
> 而「导出」的用户价值是「文件确实出现在一个我找得到的地方」，下载目录已满足。
> 将来要可选题路径，只改 `save_text` 一个函数，页面侧接口不变。
>
> **验证**：`port37` 端到端 **7/0**（含「`showSaveFilePicker` 零调用」这条反向断言）+
> `mut37_dyn` **3/3**。
>
> **仍待处理**：导入侧没改 —— WebView2 支持 `<input type=file>`，`importJSON` 原样可用；
> 但 `HAS_FS` 为真时 `backupAs` 会先进宿主分支，这条已在 M2 覆盖。

> **本文档的写法约束**：不写行号、不写字节数、不写页面数。
> 一切锚点用**函数名 / 常量名 / 选择器**，改代码不会让本文失真。
> 凡标「待实测」的，是设计上已给出兜底、但结论需在 M1 用真实壳跑一次才能定的条目。

---

## 0.0 先分清两个词

| 层 | 含义 | 本项目的现状 |
|---|---|---|
| **桌面端** | 形态类别（相对移动端）：独立窗口、侧栏、三列、键盘、文件、托盘 | 设计思路这一层，**平台无关** |
| **Windows 端** | 该形态在 Windows 上的落地：Tauri 2 + WebView2 + NSIS + `%APPDATA%` + 注册表深链 + SmartScreen | 实现这一层，**当前只有这一个落地** |

页面里 0 处 `navigator.platform` / `process.platform`，所以「换平台」不等于「重写页面」；要换的是壳，外加下面三处判据。

| 判据 | 已经怎么处理 |
|---|---|
| `runMode()` | 认 `tauri:` 协议 —— 壳在、但桥没注入时身份仍是桌面壳 |
| `protoOnline()` / `syncOnline()` | 认 `tauri:`。**Tauri 的 origin 分平台**：Windows/Android 是 `http://tauri.localhost`，macOS/Linux/iOS 是 `tauri://localhost`。只认 http(s) 的话，换到 macOS 会让云同步静默停用 |
| `RUN_MODE_TXT` | 写「桌面应用」，不写「Windows 应用」 |

> 认了 `tauri:` 只等于把闸门打开；跨域仍要靠壳里把 `window.fetch` 换成 Tauri http 插件。

---

## 0. 结论摘要

**没有「在 Tauri 2 下实现不了」的功能。** 但有三类必须提前处理，否则会以「不报错、功能消失」的形式失败：

| 类别 | 数量 | 后果 |
|---|---|---|
| A 静默失效 | 3 | 拖拽、外链、导出 —— 点了没反应，控制台干净 |
| B 走错实现层 | 3 | 文件绑定、主存储位置、云同步跨域 —— 能跑，但数据落在不该落的地方 |
| C 设计假设出错 | 2 | 窄窗变只读、关窗丢数据 —— 用户会当成 bug 报上来 |

---

## 1. 运行形态与 origin

| 项 | 结论 |
|---|---|
| 前端来源 | Tauri 2 在 Windows 上用 `http://tauri.localhost`（自定义协议，非 `file://`） |
| 是否安全上下文 | 是。`*.localhost` 属浏览器「可信来源」，`crypto.subtle`、剪贴板、FSA 的前置条件成立 |
| 对 `syncOnline()` 的影响 | 返回 true —— 云同步闸门**默认打开**（`file://` 下是关的） |
| 代价 | 页面从「与后端同源」变成**跨域**，见 §4 |

> 这一条是整个方案的地基：**只要 origin 是 http(s)，现有代码里所有「协议判定」都会走「在线」分支**，不需要为壳改任何闸门。但「在线」不等于「能连通」，跨域是另一件事。

---

## 2. 能力矩阵

| 能力 | Windows 壳 | 网页 https | 网页 file:// |
|---|---|---|---|
| 数据自动落盘 | ✅ 文件（`%APPDATA%`） | ✅ localStorage + 可选文件 | ✅ localStorage |
| 云端同步 | ✅（经 `WBHost` 代理，见 §4） | ✅ 同源直连 | ❌ 静默停用 |
| 连接本地数据文件 | ✅ 固定路径（不需要选择器） | ✅ FSA | ⚠️ 句柄可存不可恢复 |
| 导出 JSON | ✅ 系统保存对话框 | ✅ 浏览器下载 | ✅ 浏览器下载 |
| 外链打开 | ✅ 系统浏览器 | ✅ 新标签页 | ✅ 新标签页 |
| 列面板拖拽 | ✅（需关 `dragDropEnabled`） | ✅ | ✅ |
| 托盘 / 单实例 / 自启 / 通知 | ✅ 插件 | ❌ | ❌ |
| 深链 `worklife://` | ✅ NSIS 注册表 | ❌ | ❌ |
| 自动更新 | ✅ `plugin-updater` | ❌（靠刷新） | ❌ |

页面侧已用 `runMode()` 把这个矩阵暴露给用户（见 `capRows()`），避免「能力缺失」被误读成「功能坏了」。

---

## 3. 数据与文件

### 3.1 落盘位置

```
%APPDATA%\<bundle-id>\data.json        主数据（每次改动写，500ms 防抖）
%APPDATA%\<bundle-id>\backup\*.json    轮转备份（保留最近 N 份）
%LOCALAPPDATA%\<bundle-id>\EBWebView\  WebView2 自己的 profile（localStorage 在这里）
```

⚠️ **两者不是同一个目录**。`localStorage` 落在 LOCALAPPDATA 的 WebView 容器里，卸载重装若清容器就会丢——这正是必须把主数据搬到 APPDATA 的原因（PRD 成功判据第 4 条：卸载重装数据仍在）。

### 3.2 写入链路

```
改动 → scheduleSave()（500ms 防抖） → doSave()
        ├─ localStorage.setItem(镜像，兜底)
        └─ WBHost.writeFile(data.json)   ← 壳存在时才有
```

- **保留 localStorage 镜像**：它是断链时的最后一道保险，也是网页端继续可用的前提。
- **删除「绑定任意本地文件」**：`store.mode='file'` 在壳里没有意义——路径由应用决定。
- 备份从「另存为」改为「导出到指定文件夹」，走 `plugin-dialog`，不再依赖 `a[download]`。

### 3.3 请求退出

`beforeunload` 在 Tauri 的关窗路径上**不保证执行**（`CloseRequested → destroy webview`）。
必须在 Rust 侧拦截：

```
onCloseRequested → preventDefault() → emit("flush") → 前端 doSave() → 回信 → destroy()
```

前端回信超时（如 1.5s）则强关，避免关不掉的窗口。

---

## 4. 云同步与跨域

| 项 | 网页 https | Windows 壳 |
|---|---|---|
| origin | 与 endpoint 同源 | `http://tauri.localhost` |
| 请求 | 直连 | **跨域**，preflight 带 `Origin: http://tauri.localhost` |
| 结论 | 不变 | 取决于后端 CORS 策略（代码里 0 处 CORS 设置，全在 SDK 内） |

**兜底方案（已定）**：在 SDK 加载**之前**把 `window.fetch` 换成 `@tauri-apps/plugin-http` 的 fetch。

- 请求从 Rust 侧发出，不受 CORS 约束；
- 鉴权仍是 SDK 自己的 bearer token，不依赖 cookie；
- 注入点必须在 `ensureCloud()` 之前，且只在 `window.WBHost` 存在时替换——网页端行为一字不变。

⚠️ 顺序是命门：SDK 是运行期动态注入的 `<script>`，若在它之后替换 `fetch`，SDK 内部可能已经抓走了原始引用。

---

## 5. 窗口与布局

| 项 | 结论 |
|---|---|
| 侧栏 / 主区 / 第三列 | 252 / 1fr / 400（`DETAIL_MIN=1080` 时才开第三列） |
| 1440 窗口下主区宽度 | ≈ 760px，比全屏网页窄，但不需要为桌面重排 IA |
| 20 页 55 视图 | **不需要改结构**；侧栏分组已能承载 |
| 最小宽度 | `minWidth: 900`（配合 §10-C1） |
| 窗口尺寸单位 | **逻辑像素**。1440×940 在 150% 缩放下 = 2160×1410 物理像素，1080p 屏放不下 |

**窗口状态**：记忆上次的位置 / 尺寸 / 最大化。首次启动居中，尺寸取「屏幕可用区域的 90%」与 1440×940 的较小者——不要照抄 PRD 的绝对值。

---

## 6. 输入体系

现状只有 5 类键盘行为，桌面端需要补齐：

| 输入 | 现状 | Windows 端 |
|---|---|---|
| `Ctrl/Cmd+K` 搜索 | ✅ 有 | 保留 |
| `Enter` 快速新建（三处） | ✅ 有 | 保留 |
| `Esc` 关弹窗 / 详情 | ✅ 有 | 保留 |
| `Tab` 焦点环（弹窗内） | ✅ 有 | 保留 |
| 右键菜单 | ❌ 无 | 壳内提供原生菜单（复制 / 粘贴 / 检查（仅调试）） |
| 拖入文件导入 | ❌ 无 | P2：**页面内**用 `dataTransfer.files` 实现（壳不注册 drop handler），已随 v82 落地
| 双击行打开详情 | ❌ 无 | 可选，P2 |
| 全局热键 | ❌ 无 | `plugin-global-shortcut`，默认不注册（避免抢键） |

⚠️ WebView2 默认启用 `F5` / `Ctrl+R` 刷新。刷新会丢内存态（`ui` 全部重置）。壳里应禁用这两个加速键，或接受「刷新 = 回到首页」。

---

## 7. 系统集成

| 能力 | 方案 | 优先级 |
|---|---|---|
| 单实例 | `plugin-single-instance`：第二次启动聚焦已有窗口 | P0 |
| 托盘 | `TrayIcon` 内置：显示 / 隐藏 / 退出 | P1 |
| 开机自启 | `plugin-autostart` | P1 |
| 系统通知 | `plugin-notification`（打卡提醒、备份失败） | P1 |
| 全局热键 | `plugin-global-shortcut`（默认关） | P2 |
| 深链 `worklife://` | `plugin-deep-link` + NSIS 写注册表；落点复用页面已有 `PAGE_ALIAS` 机制 | P2 |
| 任务栏进度 | 无官方插件，需 `windows` crate 自写 | P3（可砍） |
| 自动更新 | `plugin-updater` + 签名密钥 + 静态 JSON 清单 | P1 |

⚠️ 深链**不要**在 Rust 侧另建页面白名单。页面已有 `PAGE_ALIAS` / `HIDDEN_PAGES`（服务 Android/Harmony 深链），桌面端复用同一套：壳只负责把 id 传进来。

---

## 8. 宿主桥协议

页面已经有一个只读探测的桥：`widgetHost()` 认 `WBWidget / AndroidWidget / HarmonyWidget`。

**Windows 壳必须用另一个名字：`WBHost`。** 原因见 §10-C1：`isMobileShell()` 认的是前三个名字，桌面壳若叫 `WBWidget` 会让全应用进入只读。

```
window.WBHost = {
  v: 1,                       // 协议版本，页面侧做兼容判断
  readFile(): Promise<string>,
  writeFile(json): Promise<void>,
  saveDialog(name, text): Promise<string|null>,
  openExternal(url): Promise<void>,
  notify(title, body): Promise<void>,
  onFlush(cb): void,          // 壳发「要关窗了」，页面回 flushDone()
  flushDone(): void
}
```

约定：

1. **能力探测不靠版本号靠方法**：`typeof WBHost.writeFile === 'function'`，缺方法即降级。
2. **页面不得假设桥存在**：每个调用点都要有浏览器分支（现有 `HAS_FS` / `inSandbox` 的分支就是先例）。
3. `runMode()` 已经把 `window.WBHost` 识别为 `'shell'`，新增能力时把判定挂进去即可。

---

## 9. 安全

| 项 | 方案 |
|---|---|
| CSP | Tauri 默认 `csp: null`（不限制）。若开启，必须同时放行：`script-src` 三个 CDN 域、`connect-src` 云 endpoint + `ipc:` + `http://ipc.localhost` |
| 外链 | 一律 `openExternal` → 系统浏览器；页面内不导航 |
| 本地文件 | 只允许读写 `%APPDATA%\<bundle-id>\` 下的文件；不开放任意路径读取 |
| DevTools | 仅 debug 构建开启；release 关 |
| 更新 | 签名校验失败即拒绝安装 |

⚠️ CSP 是「一开就全挂」的典型：漏 `ipc:` 会让 `invoke` 全部失败，漏 CDN 会让 `ensureCloud()` 三个源全超时，表现和「云服务挂了」一模一样。

---

## 10. 八条设计约束（踩坑清单）

### A1 列面板拖拽必须关 `dragDropEnabled`

- **为什么**：Tauri 2 该项默认 `true`；Windows 上 wry 对每个 WebView2 子窗口调 `RevokeDragDrop()`，再注册只认 `CF_HDROP` 的投递目标。
- **不做会怎样**：页面只收到 `dragstart`，`dragover` / `drop` / `dragend` 全无。表现是「拖柄能按、行变半透明、松手后什么都没发生」。
- **怎么验证**：装壳后打开任一表格 → 列 → 拖 ⠿，行序应立即变化。
- **页面侧前置（已随 v82 落地）**：
  1. **断链自愈** —— `VCDRAG` 不能只在 `dragend` 里清。收不到 `dragend`（拖出窗口松手 / 拖拽中被重绘）会永久卡住：该行半透明、守卫失效、再 `drop` 一次会按陈旧 `base/from` 提交错误列序。现由 `vcReset()` 统一出口 + `refreshAll` 首行清理 + `vcAlive()` 游离节点判定 + 3 秒兜底（首个 `dragover` 撤计时）四层兜住。
  2. **文件落点守卫** —— 关掉原生拖放后 WebView2 自己接管 `CF_HDROP`，拖文件到窗口会**导航成白屏**。`onFileDrag` 只拦 `types` 含 `Files` 的，其余放行（无差别 `preventDefault` 会吞掉页内文本拖拽）。

#### A1 的失效边界（出现任一条就改指针事件）

| 会失效 | 说明 |
|---|---|
| 多窗口 | `dragDropEnabled` 是 per-window 且仅创建时生效，新窗口默认回到 `true` |
| 触屏 / 手写笔 | 触摸输入根本不发 `dragstart` |
| 壳里再注册 drop handler | 例如为导入去接 `on_drag_drop_event`，会重新 `RevokeDragDrop`，全线复现 |

切换判据（可 grep）：`src-tauri` 出现 `WebviewWindowBuilder` / `on_drag_drop_event`；或触屏上拖 ⠿ 无反应；或发布门槛要求触摸设备可用。
**不是切换理由**：DPI 缩放、远程桌面、触控板、单窗口鼠标场景。

### A2 外链必须走 `openExternal`

- **为什么**：`linkHTML` 生成 `target="_blank"`；Tauri 不会把它交给系统浏览器。
- **不做会怎样**：点了无反应，或在应用内导航把当前页顶掉（丢 `ui` 状态）。
- **怎么验证**：任意 url 字段点开 → 系统默认浏览器打开，应用窗口不变。

### A3 导出必须走系统对话框

- **为什么**：`exportJSON` 用 Blob + `a[download]`；WebView2 的下载依赖 `DownloadStarting` 事件，Tauri 无默认落盘 UI。
- **不做会怎样**：点「导出 JSON」后文件可能根本没生成，而 toast 已经说「已导出」。
- **怎么验证**：点导出 → 出现系统保存对话框 → 选路径 → 文件存在且能再导入。

### B1 文件绑定换成固定路径

- **为什么**：`store.mode='file'` 依赖 FSA 选择器 + IndexedDB 存句柄；WebView2 里 FSA 可用性受 transient activation 约束，句柄跨重启恢复不可靠。
- **不做会怎样**：用户每次启动都要重新选文件；或者「恢复了」但写入的是旧文件。
- **怎么验证**：连续启动 3 次，`fileName` 一直显示同一路径，且改动都落进该文件。

### B2 主存储搬到 `%APPDATA%`

- **为什么**：`localStorage` 落在 `%LOCALAPPDATA%\<bundle>\EBWebView`，约 10MB 上限，代码里没有 quota 检测。
- **不做会怎样**：数据「在」，但卸载重装清容器就没；或超限后 `setItem` 抛错，只显示一句「保存失败」。
- **怎么验证**：把数据目录截图存档 → 卸载 → 重装 → 数据仍在。

### B3 云同步换 `window.fetch`

- **为什么**：origin 变 `http://tauri.localhost`，与 endpoint 不再同源。
- **不做会怎样**：登录与同步全部报「网络不可用」，但网页版一切正常——极难定位。
- **怎么验证**：壳内登录 → 邮箱收码（v98 起登录用邮箱验证码）→ 同步成功；同时用 devtools 确认请求来自 Rust 侧（无 preflight 失败）。

### C1 权限判据不能再用窗口宽度

- **为什么**：`fieldWritable` / `recordCreatable` / `mobileReadonlyBanner` 原本挂在 `mobileViewOn()`（`innerWidth<=820`）上。桌面窗口可缩放，且 `innerWidth` 是 CSS 像素——1440 逻辑宽在 175% 缩放下 ≈ 823。
- **不做会怎样**：**整个应用静默变成「手机端只读」**，写不进去；高 DPI 笔记本上甚至不用拖窗口。
- **现状**：已在 v80 修完——新增 `isMobileShell()`（认 `WBWidget/AndroidWidget/HarmonyWidget`），四处权限门改用它；`mobileViewOn()` 本体保留，继续管交互形态（拖柄是否渲染、删除是否用 `confirm`）。
- **怎么验证**：`_qa/runmode_p1.js` 已把「窗口 790px 时仍可写」「注入 WBWidget 后立刻只读」钉住。
- **对壳的要求**：`minWidth: 900`；桥名 **`WBHost`**，不得是 `WBWidget`。

### C2 关窗必须先 flush

- **为什么**：`beforeunload` 在 `CloseRequested → destroy` 路径上不保证执行；`scheduleSave` 有 500ms 防抖。
- **不做会怎样**：改完最后一笔就关窗，那 500ms 内的改动丢失——且没有任何提示。
- **怎么验证**：改一条记录后 200ms 内点关闭 → 重开 → 改动还在。

---

## 11. 发布

| 项 | 决策 |
|---|---|
| 渠道 | 仅 GitHub Releases（`.exe` / `.msi`），不上商店 |
| 安装器 | NSIS 优先（深链注册表、安装目录可选）；MSI 作为备选 |
| 代码签名 | **未买证书** → 首次安装弹一次 SmartScreen，文档里明说 |
| 应用标识 | `com.xiren.worklife` —— 与 Android / Harmony 一致，**不随改名变**（改名只改显示名）；**发布后不可改**，且 `bundle-id` 决定 `%APPDATA%` 目录名 |
| 体积预算 | 5–10MB（WebView2 用系统运行时，不打包） |
| 更新通道 | 静态 JSON 清单 + `plugin-updater`，签名密钥离线保存 |

⚠️ `bundle-id` 与数据目录强绑定。**在第一次发布前必须定死**，之后改就等于所有用户数据「消失」。

---

## 12. 里程碑

| 阶段 | 产出 | 验收 | 阻塞项 |
|---|---|---|---|
| **M0** | 本文档 + 网页端能力明示 + 手机端冻结 | 文档评审通过；`_runall core` 全绿 | — |
| **M1** | 工具链 + 空壳可启动 | 双击出窗口，加载现有 HTML，数据落 `%APPDATA%` | Rust、MSVC Build Tools、Tauri CLI |
| **M2** | 系统集成 | 单实例、关闭 flush、外链、导出、托盘 | 应用标识定稿 |
| **M3** | 发布 | NSIS 包可装可卸、更新通道通、深链可用 | 签名证书（可选） |

M1 内必须先跑掉 §13 的三项实测，结论回填本文档。

---

## 13. 待实测（M1 内完成，各 10 分钟）

| # | 问题 | 影响 | 已定兜底 |
|---|---|---|---|
| 1 | `http://tauri.localhost` 下 `showSaveFilePicker` 是否可用 | 决定「文件绑定」是「建议替换」还是「必须替换」 | 一律替换成 `WBHost`，不做兼容分支 |
| 2 | `a[download]` 是否静默失败 | 决定 A3 的紧急程度 | 一律改走系统对话框 |
| 3 | 后端是否放行 `Origin: http://tauri.localhost` | 决定 B3 是否必须上 http 插件 | 直接上插件（Rust 侧请求），不赌 CORS |

---

## 14. 与其它文档的关系

| 文档 | 关系 |
|---|---|
| `PRD-Windows.md` | 需求来源。本文不改需求，只把「怎么做」与「哪里会踩坑」写清；两处冲突以本文为准：窗口尺寸（逻辑像素问题）、云同步（PRD 写「剥离」，现改为「必须可用」） |
| `BUILD-CHECKLIST.md` | 执行清单。B01–B08 仍全未开工，本文 M1 对应它的 B01–B05 |
| `RELEASING-Windows+HarmonyOS.md` | 选型理由。本文补充「origin 合法 ≠ 云同步可用」这一条 |
| `手机端开发文档.md` | **已暂停**。其中「手机写权限」相关章节仍描述 `fieldWritable` 口径，v80 后应理解为「宿主判据」 |
