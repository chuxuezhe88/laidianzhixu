# 来点秩序

本地优先的单文件工作台：任务、行动、习惯、专注、关卡、图书馆、知识库与内容创作。
数据默认只保存在本机，不依赖后端也能使用。

当前公开基线：**v131（整理中）**。v130 的 Windows 桌面版与 Android 伴侣版已发布。

## 特性

- **单文件页面**：`src/` 分片拼接成一份 HTML，浏览器可直接打开
- **本地优先**：localStorage / 桌面数据文件 / Android 私有影子
- **JSON 导入导出**：统一包装 `format=laidian`、`exportVersion=1`
- **移动伴侣**：卡片、底部筛选抽屉、SAF 文件通道、返回键逐级关闭
- **可验证**：构建检查、静态断言、行为测试、变异审计、用户 UAT

## 快速开始

### 直接打开

用 Chrome 或 Edge 打开 `工作生活台.html`。

### 从源码构建

```bash
node tools/build.mjs          # 拼装四份逐字节一致的制品
node tools/build.mjs --check  # 只校验，不写入
node tools/check-src.mjs      # 片单完整性 / 编号 / 外壳配平 / 内联脚本语法
node tools/gate.mjs           # 快速门禁
node tools/gate.mjs --full    # 全量套件 + 变异审计
```

要求：Node.js ≥ 18；完整门禁还需要 Edge/Chromium 与对应测试环境。

### Android

`native/android/` 是 WebView 外壳。页面先构建，再同步到 assets：

```bash
node tools/build.mjs
bash native/sync-page.sh
cd native/android
./gradlew :app:assembleDebug
```

正式签名材料不进入仓库；参考 `native/android/signing.properties.example`。

## 目录

```text
src/               源码分片与 manifest
tools/             构建、门禁、发布、打包、断言闸门
_qa/               静态断言、行为套件、变异审计
test/              纯函数单测
native/windows/    Tauri 2 桌面壳
native/android/    Android WebView 壳
demo/              确定性 UAT 夹具
docs/              架构、测试、发布与路线
工作生活台.html     构建产物（勿手改）
```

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

- 桌面数据默认在 `%APPDATA%\com.xiren.worklife\data.json`
- 网页数据在浏览器 localStorage
- Android 数据在应用私有存储，并保留私有影子副本
- **明文存储，没有应用锁**；敏感数据请自行评估
- 云同步是可选功能，需要自行配置；默认不联网

公开仓库不包含任何个人数据、真实备份或签名材料。

## 测试与验收

- `node tools/build.mjs --check`
- `node tools/check-src.mjs`
- `node tools/gate.mjs`
- `node tools/gate.mjs --full`

用户 UAT 由使用者本人完成；详细流程见 `docs/`。

## 参与与安全

- 安全问题：[SECURITY.md](SECURITY.md)
- 隐私说明：[PRIVACY.md](PRIVACY.md)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 第三方组件：[NOTICE](NOTICE)

## License

[MIT](LICENSE)
