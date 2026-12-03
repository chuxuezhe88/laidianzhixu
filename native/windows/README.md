# Windows 端骨架（Tauri 2）

> 状态：**已构建成功（2026-11-16）**。
> 产物：`src-tauri/target/release/bundle/nsis/来点秩序_0.1.0_x64-setup.exe`（1.28 MB）
> 主程序：`src-tauri/target/release/worklife.exe`（3.7 MB，产品名/版权已写入 PE 资源）
>
> 实测环境：Rust 1.100.0（msvc）+ VS 2022 Community + Node 22.22.2 + WebView2 157.0.4341.46
> 构建耗时：debug 2m05s / release 2m37s / NSIS 打包约 1 分钟

---

## 零、三个实测坑（都踩过了，别再踩）

| 坑 | 现象 | 解法 |
|---|---|---|
| **fat LTO 让 rustc 僵死** | `lto = true` + `codegen-units = 1` 下，rustc 存活 19 分钟但 CPU 只跑了 3.9 秒，`target` 下无新文件 | `Cargo.toml` 的 `[profile.release]` 先不开 LTO。同配置 debug 2 分钟就过，说明不是代码问题 |
| **PowerShell 把正常日志当错误** | `$ErrorActionPreference='Stop'` 时，Tauri CLI 写 stderr 的 Info 日志触发 `NativeCommandError`，构建在第 4 步直接终止 | 调用外部命令前后临时切 `Continue`，只看 `$LASTEXITCODE`（`build.ps1` 已处理） |
| **`tauri` 是 ps1 垫片** | 执行策略禁止运行脚本 → `tauri build` 直接失败 | 调 `tauri.cmd`，或先 `Set-ExecutionPolicy -Scope Process Bypass` |

此外：`verify-env.ps1` 会自动把 `%USERPROFILE%\.cargo\bin` 补进 PATH——
rustup 改的是用户环境变量，已开着的终端读不到，不补就会一直报「rustc 未找到」。

---

## 一、这个骨架锁定了什么

只锁定**不会因业务变化而改动**的层：

| 项 | 值 | 为什么必须现在定 |
|---|---|---|
| 标识符 | `com.xiren.worklife` | 一旦发版，它决定 `%APPDATA%` 目录、注册表项、升级路径；改它等于用户数据「搬家」 |
| 落盘根 | `%APPDATA%\com.xiren.worklife\` | 与标识符绑定；Tauri 的 `app_data_dir()` 由它推导 |
| 前端产物 | `dist/index.html` | 主文件名必须保持 `工作生活台.html`（项目硬约束），构建时复制为 `index.html` |
| 窗口拖拽 | `dragDropEnabled: false` | 不关掉，列面板拖拽在 WebView2 里**必失效**（wry 对子窗口 `RevokeDragDrop()`） |
| 桥名 | `WBHost` | 不能叫 `WBWidget`——页面用 `WBWidget` 认「手机壳」，桌面壳用同名会让全站变只读 |
| 外链/导出 | 走 `plugin-opener` + 系统对话框 | 原生 `target="_blank"` 与 `a[download]` 在 WebView2 下**静默无反应** |

**不锁定的**（必须等真包跑起来才定）：插件清单、CSP 细节、NSIS 安装页文案、图标资源、自动更新策略。
提前设计这些会返工，因为它们依赖实际行为而非文档。

---

## 二、目录约定

```
native/windows/
├── README.md                 本文件
├── .gitignore
├── verify-env.ps1            环境自检（Rust / Node / WebView2）
├── build.ps1                 一键构建（复制 dist → 编图标检查 → cargo tauri build）
├── dist/                     构建中间产物（生成物，不入库）
│   └── index.html            ← 由 build.ps1 从 ../../工作生活台.html 复制
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/
    │   └── default.json
    ├── icons/                ← 需先生成（见第三节第 4 步）
    └── src/
        ├── main.rs
        └── lib.rs
```

---

## 三、首次构建步骤（装好 Rust 后照做）

### 1. 装 Rust

```powershell
# 国内网络建议用清华镜像，官方源常超时
$env:RUSTUP_DIST_SERVER = "https://mirrors.tuna.tsinghua.edu.cn/rustup"
$env:RUSTUP_UPDATE_ROOT = "https://mirrors.tuna.tsinghua.edu.cn/rustup/rustup"
winget install Rustlang.Rustup
# 或：https://mirrors.tuna.tsinghua.edu.cn/rustup/dist/... 下载 rustup-init.exe
```

装完新开一个终端，`rustc --version` 应有输出。MSVC 工具链需要 Visual Studio Build Tools
（`winget install Microsoft.VisualStudio.2022.BuildTools`，勾选「使用 C++ 的桌面开发」）。

### 2. 自检

```powershell
cd native/windows
.\verify-env.ps1
```

四项全绿再往下走。

### 3. 装 Tauri CLI

两种装法，**实测 npm 版快一个数量级**（9 秒 vs 编译数分钟）：

```powershell
# 推荐：下载预编译二进制
npm i -g @tauri-apps/cli@^2 --registry https://registry.npmmirror.com

# 另一种：本地编译（慢，但不需要 Node）
cargo install tauri-cli --version "^2" --locked
```

两者命令名不同：npm 版是 `tauri build`，cargo 版是 `cargo tauri build`。
`build.ps1` 会自动探测用哪一个，不用手改脚本。

同时建议配 crates 镜像（`%USERPROFILE%\.cargo\config.toml`，否则首次构建拉依赖会很慢）：

```toml
[source.crates-io]
replace-with = 'ustc'

[source.ustc]
registry = "sparse+https://mirrors.ustc.edu.cn/crates.io-index/"
```

### 4. 生成图标（必须，否则构建报错）

准备一张 1024×1024 的 PNG（应用图标），然后：

```powershell
npx @tauri-apps/cli icon .\icon-source.png
# 产物会落在 src-tauri/icons/，包含 icon.ico 与各尺寸 png
```

> 图标可以先用占位图跑通流程，视觉定稿后再替换——**它不影响任何业务代码**。

### 5. 构建

```powershell
cd native/windows
.\build.ps1
```

产物：`src-tauri/target/release/bundle/nsis/来点秩序_0.1.0_x64-setup.exe`

开发调试（热重载前端）：

```powershell
cd native/windows/src-tauri
cargo tauri dev
```

---

## 四、构建脚本做了什么

`build.ps1` 的顺序（不要调换）：

1. **校验源文件存在**：`../../工作生活台.html`
2. **复制到 `dist/index.html`**
   - 为什么复制而不是改名：主文件名是项目硬约束，且 `*-备份.html` 不能进包
   - 复制后 `dist/` 里只有这一个文件，包体干净
3. **检查 `src-tauri/icons/icon.ico`**：缺失则直接失败并提示第 4 步
4. **`cargo tauri build`**
5. **打印产物路径**

---

## 五、后续接入点（现在不做）

按依赖顺序，每项都要真包验证：

| 阶段 | 要做的事 | 关键坑（见 `docs/Windows端设计方案.md`） |
|---|---|---|
| M1 | 数据落盘：Rust 侧 `read_doc` / `write_doc`，页面侧把 `saveLocal` 指向桥 | 不要用 FSA（句柄跨重启不可靠）；`localStorage` 只有约 10MB 且落在 `EBWebView` 里 |
| M1 | 桥名 `WBHost` + `runMode()` 认 `tauri:` | 已就绪，无需改动 |
| M2 | 外链：拦截 `a[target=_blank]` → `plugin-opener` | 不拦就是「点了没反应」 |
| M2 | 导出：`a[download]` → 系统保存对话框 | 同上，且可能静默丢弃 |
| M3 | 云同步：`window.fetch` 换成 Tauri http 插件 | `origin` 变 `http://tauri.localhost` → 跨域 |
| M3 | 关窗前 flush：`onCloseRequested` → preventDefault → 保存 → destroy | `beforeunload` 在 WebView2 不保证执行 |
| M4 | 文件拖入：拦 `types` 含 `Files` 的 dragover/drop | 关掉 `dragDropEnabled` 后由页面接管 |

---

## 六、已知限制（写在这里，避免以后当成 bug 查）

1. **release 未开 LTO**：为绕开 rustc 僵死，`[profile.release]` 只留 `opt-level="s"` + `strip` + `panic="abort"`。
   出包 1.28 MB 已经够小；要再压体积，单独试 `lto = "thin"`（不要试 `true`）。
2. **`productName` 用中文**：exe 与安装包带中文名，实测 NSIS 打包正常、PE 资源里的
   产品名/版权/版本都正确（控制台里看到的乱码只是终端编码，不是文件问题）。
3. **没有插件**：只依赖 `tauri` 核心。M2 才加 `opener` / `dialog`。
4. **不做自动更新**：需要签名密钥与更新服务器，属 M4 之后。
5. **`target/` 约 5.2 GB**：已在 `.gitignore` 里；`cargo clean` 可回收。
6. **GUI 未做启动验证**：构建产物已生成且 PE 资源正确，但「双击能不能正常出窗口」
   需要你亲自跑一次——这是唯一无法用命令行替代的验证。
