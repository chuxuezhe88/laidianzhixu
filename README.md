# 来点秩序 · 工作生活台

> 单文件个人工作台：任务 / 行动 / 习惯 / 专注 / 关卡 / 成就 / 图书馆 / 知识库 / 问答库 / 内容创作，
> 数据全在本地，**不依赖任何后端也能用**。

![来点秩序 · 仪表盘](docs/assets/v1322-readme.png)

当前公开版本：**v136.4**。v136.4 为质量收口：对比度扫描进门禁、主题令牌修正、单实例验证；移动端/云同步设计在私有仓维护，公开版本保持本地优先。旧版二进制因第三方 SDK 安全清理已撤下，仅保留版本记录与源码。

## 现在是什么状态

| 端 | 状态 |
|---|---|
| **Windows 桌面版** | **v136 已发布**；旧版安装包已撤下 |
| **Android** | **v136 已发布**；旧版 APK 已撤下 |
| **HarmonyOS** | **仅保留源码**；未构建、未验收、未发布 |

- 19 个页面 / 23 个数据集 / 63 个视图；93 片源码纯拼接成一份 HTML（约 658 KB）
- 桌面版：Tauri 2 + WebView2，安装包 NSIS（约 1.4 MB，文件名带版本），自签名证书（有效期到 2029-11-22）
- 数据：`%APPDATA%\com.xiren.worklife\data.json`，原子写 + 每日快照（保留 14 份）+ 坏数据恢复态
- 云同步：可选，**默认关闭**；公开源码不包含作者云配置，部署者需自行填写（第三方 SDK 许可状态见 `NOTICE`）
- 更新检查：设置 → 关于（手动，或每 24h 静默；只提示，不自动安装）

> Windows 文件版本与 NSIS 安装包名由 `package.json` 注入：文件版本 `136.0.0` ↔ 应用内 `v136`（同一 major）。

## 快速开始

### 直接运行页面

用 Chrome / Edge 打开仓库根的 `工作生活台.html` 即可（数据存 localStorage）。

### 从源码构建与校验

```bash
node tools/build.mjs          # 按 src/manifest.json 拼装产物（四份逐字节一致）
node tools/build.mjs --check  # 只校验，不改文件
node tools/gate.mjs           # 快速门禁（54 步，约 2–6 分钟）
node tools/gate.mjs --full    # 加 16 套行为回归 + 变异总审计
```

### 发布 Windows 安装包

```bash
node tools/release.mjs        # 预检 → 构建 → 门禁 → 打包 → 签名 → 安装 → 验签 → CDP 冒烟
node tools/release.mjs --dry-run   # 只打印计划，零副作用
```

前置：Node ≥ 18、Rust 工具链、Tauri CLI（`npx @tauri-apps/cli@2`）、Windows SDK 的 `signtool.exe`。
发布细节与失败模式见 `docs/release.md`。

## 目录结构

```
src/               源码分片（93 片，由 manifest 拼装；不是模块，是纯拼接）
tools/             构建 / 门禁 / 发布 / 断言闸门 / 契约检查
_qa/               断言与行为套件（data.js、v*_*.js、变异）
test/              纯函数单测（node:test）
native/windows/    Tauri 2 桌面壳（Rust + WebView2）
native/android/    Android 壳（v130 / v131.1 / v132 / v132.2 / v133 / v134 / v135 / v136 已发布）
native/harmony/    鸿蒙壳（仅源码保留，未构建/未验收/未发布）
工作生活台.html     产物（由 src 生成，永不手改）
docs/              架构 / 测试 / 发布 / 路线与专题文档
```

## 文档索引

| 文档 | 内容 |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | 单文件架构、片单、数据模型、变更作业规程 |
| [`docs/testing.md`](docs/testing.md) | 三层测试、断言闸门、门禁步骤、变异体系 |
| [`docs/release.md`](docs/release.md) | 版本协议、发布流程、签名、数据位置与版本证据 |
| [`docs/roadmap.md`](docs/roadmap.md) | 桌面 v1 完成定义、待办、移动端 deferred、GitHub 上线清单 |
| [`docs/变异套件体系.md`](docs/变异套件体系.md) | 变异测试专题（testing.md 的展开） |
| [`docs/年度维护清单.md`](docs/年度维护清单.md) | 日常/年度维护动作 |
| [`docs/手机端开发文档.md`](docs/手机端开发文档.md) | 手机端矩阵（由 `_qa/mobile_matrix.js` 生成，不手改） |
| [`docs/开发文档.md`](docs/开发文档.md) | 旧入口，已拆分为上面四份，保留跳转 |

## 输入 / 输出示例

### 输入

在任务页新建一条任务，例如：

```text
标题：整理本周复盘
状态：待开始
截止日：2026-12-05
```

也可以在「快速新增」里输入一条行动或笔记。输入只写本地数据，不会自动上传。

### 输出

在「数据与设置 → 数据与备份」点「导出 JSON」，得到统一包装：

```json
{
  "format": "laidian",
  "exportVersion": 1,
  "appVersion": "v131",
  "schemaVersion": 7,
  "exportedAt": "2026-12-02T00:00:00.000Z",
  "data": {
    "version": 7,
    "settings": { "name": "来点秩序" },
    "dev": {
      "tasks": [
        { "id": "example-1", "title": "整理本周复盘", "status": "待开始", "due": "2026-12-05" }
      ]
    }
  }
}
```

重新导入时，选择这个 JSON，先看「导入预览」的条数变化，再确认导入。`exportVersion` 是文件包装版本，`schemaVersion` 是数据结构版本，两者不要混用。

## 数据与隐私

- 数据默认落在 `%APPDATA%\com.xiren.worklife\data.json`；同目录 `data.bak.json` 与 `backups/` 是自动备份
- **明文存储**：没有加密、没有应用锁。敏感数据请自行评估风险（`docs/roadmap.md` P2）
- 云同步是可选功能：公开源码中的 `CLOUD_CFG` 默认留空，**默认关闭**；部署者需自行填写
- 本仓库采用 MIT 许可证，见 `LICENSE`

## 参与与安全

- 安全问题：[SECURITY.md](SECURITY.md)
- 隐私说明：[PRIVACY.md](PRIVACY.md)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 第三方组件：[NOTICE](NOTICE)

## 手机端说明

Android / HarmonyOS 壳、桌面小组件协议与相关测试仍保留在仓库。v130、v131.1、v132、v132.2、v133、v134 与 v135 均已发布 Android 版本；HarmonyOS **只有源码保留，未发布**。
