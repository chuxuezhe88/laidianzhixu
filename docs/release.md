# 发布与数据

> 本文回答：版本号怎么定、怎么发 Windows 安装包、数据落在哪、出问题怎么回滚。
> 架构见 [`architecture.md`](architecture.md)；测试见 [`testing.md`](testing.md)。

## 1 · 版本协议

- `package.json` 的 **major** ↔ `APP_VERSION`（`src/app/10-LS_KEY.js`），两处必须同改。
- **patch 不动页面版本**：v93.1 页面仍是 v93，v96.1 仍是 v96，v106.1 仍是 v106。
- **Tauri 版本自动注入**（v106.2 起）：`tauri.conf.template.json` 用 `"__VERSION__"` 占位，`build.mjs` 写入 `package.json` 的版本；
  `build --check` 会校验生成物与 `package.json` 一致（不一致先红，别等装完才发现 exe 属性是旧版）。
- tag 用注释标签；发版后 `git describe --tags` 指向新 tag；工作区必须干净。
- 每个产品版本 = 一次 tag（代码提交 + 文档提交；tag 打在代码提交上）。

## 2 · 一条命令发布

```bash
node tools/release.mjs             # 全流程
node tools/release.mjs --full      # 门禁跑全量（+16 套件 +变异总审计）
node tools/release.mjs --skip-gate # 门禁已单独跑过（仍跑 build/check）
node tools/release.mjs --no-install# 纯工具/文档改动、制品未变
node tools/release.mjs --dry-run   # 只预检 + 打印计划，零副作用
```

十步：**0 预检**（版本对齐、安装目录与 signtool 存在、脏树只警告 / `--require-clean` 才拦）→
**1 构建 → 2 制品校验 → 3 门禁 → 4 打包 → 5 杀进程 → 6 签名 → 7 安装并逐字节比对 → 8 验签 → 9 冒烟**。

> 签名不依赖时间戳服务（本机三个 `/tr` 都不可达，`tauri.conf` 模板已移除 `timestampUrl`；
> `release.mjs` 有 `timestampUrl` 才传 `/tr`）——离线签名 Authenticode 仍为 Valid。

### 2.1 六类实测失败与对策

| 失败模式 | 脚本里的对策 |
|---|---|
| 安装器对同版本静默跳过（exit 0 但不写入） | 不用安装器：直接覆盖 exe + sha256 比对 |
| 重新打包后签名丢失 | 签完立刻 `Get-AuthenticodeSignature` 断言 `Valid` |
| 残留进程锁住 WebView2 配置（`0x800700AA`） | 先 kill `worklife` 与其派生的 `msedgewebview2` |
| 制品指纹与源码不符 | 前置 `build --check`，不一致直接停 |
| 装机后白屏 / 点击被吞 | CDP 冒烟：`#ntTree` 存在、侧栏 ≥8 项、页面 >200 字符、`#exitScreen` 不可见（轮询首帧） |
| 版本号未对齐 | 预检直接红 |

退出码：0 全绿；1 指明第几步失败。**不自动回滚**用户数据目录。

> ⚠️ 别用 `node tools/release.mjs 2>&1 | ...` 判断成败：PowerShell 会把原生 stderr 变成错误记录、令整条命令的 `$?` 为 false；
> 要判成败看最后一行的 `=== 结果：N/M … PASS/FAIL ===`。

### 2.2 手工兜底（release.mjs 故障时）

1. `node tools/build.mjs` —— 四份一致 + 版本号正确。
2. `node tools/build.mjs --check`。
3. `node tools/gate.mjs`（32 步）。
4. `node tools/gate.mjs --full`（+2 步）。
5. `npx @tauri-apps/cli@2 build` → **直接覆盖**已装 `worklife.exe` → `signtool` 补签名 → 校验 `Valid`。
6. 冒烟：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` 起应用 → CDP 读关键 DOM → 关进程与残留 `msedgewebview2`。

**环境坑**：WebView2 配置目录被残留进程锁住需先 kill；pwsh 重写 UTF-8 源码会乱码（用 node fs）；
`npx @tauri-apps/cli@2 build` 偶发 `ENOSPC`（C: 临时空间被前次构建残留占满），先看 `Get-PSDrive C` 余量，**重试即过**。

### 2.3 更新检查（v107）

- 关于页有「检查更新」：手动检查；启动时若有更新源且距上次 ≥24h，静默检查一次。
- 更新源是一份静态 JSON（发布到 GitHub 后把 `src/app/42-UPDATE.js` 的 `UPDATE_URL` 指向它）：
  `{ "version": "v107", "url": "https://github.com/<owner>/<repo>/releases/tag/v107", "notes": "…" }`
- 只比**主版本**（v107 > v106）；patch（106.x.y）属于工具链发版，不弹给用户。
- **只提示，不自动下载/安装**：自动安装需要 Tauri updater + 独立签名密钥与更新源，后置到发布基建就绪后。
- CSP 已放行 `api.github.com` / `raw.githubusercontent.com` / `github.com`；换域名要同步改 `build.mjs` 的 connect-src。

## 3 · 数据位置与备份

| 项 | 位置 / 策略 |
|---|---|
| 主数据 | `%APPDATA%\com.xiren.worklife\data.json`（明文 JSON） |
| 原子写 | tmp → fsync → 旧主文件改名 `data.bak.json` → rename 主文件（任何一步失败主文件不变） |
| 日快照 | `backups/data-<day>-<ts>.json`，**保留最近 14 份** |
| 浏览器回退 | localStorage 双槽 + 指针，回读校验通过才翻指针 |
| 坏文件 | 进恢复态：不 seed、不写盘；原文进隔离键，可导出 / 打开文件夹 |
| 云同步 | 可选；整文档 rev CAS + 逐记录合并，墓碑 90 天后可手动压缩 |

## 4 · 版本证据索引

| tag | commit | 内容 | 关键数字 |
|---|---|---|---|
| v93 | `f9451fe` | 删 24 个日历/时间线视图 + 开关 | 视图 91 → 67 |
| v94 | `7d833f6` | 删记账模块 | 断言约 110 条改写；data.json 28 KB → 20.9 KB |
| v95 | `66d8c6f` | 仪表盘三张列表支持字段配置 | `v90_cols` 12 → 15 条 |
| v96 | `c8636c9` | 番茄钟时长可配 + 两条自动衔接 | 设置 11 → 15 键 |
| v96.1 | `0ce627f` | 纯函数化 + 结构派生断言 | 单测 +9；抓到 `NaN→0` 缺陷 |
| v96.2 | `9ae87ad` | 工程债：`check-src` 片单守卫 | 门禁 23 → 24 步 |
| v96.3 | `fc7f5a1` | 删两个日历死键 | settings 15 → 13 |
| v96.4 | `59da728` | `check-src` 增「顶层函数唯一性」 | 604 个函数全仓唯一 |
| v96.5 | `485a344` | `25-acctBalance.js → 25-backlinks.js` | 制品逐字节未变 |
| v96.6 | `cf203b2` | `check-src` 增「无死函数」+ 切片索引 | 死函数 = 0 |
| v96.7 | `32694b3` | `release.mjs` 发布自动化 | 9/9 通过 16 秒 |
| v97 | `26ea59f` | 删除作息模块 | 页 19→18、视图 63→61、数据集 25→23 |
| v96.8 | `a5cb2c3` | 专注页可选本轮时长 | `v96_focus` 7 → 10 条 |
| v98 | `ebda755` | 登录改邮箱验证码 | `port9` 三条邮箱断言全绿 |
| v99 | `053e009` | 字段体系 + 来源库 + 参考文献 | 页 18→19、视图 61→64、数据集 23→24 |
| v100 | `9ba33b8` | 删除倒数纪念日 | 页 19→18、视图 64→63、数据集 24→23 |
| v101 | `f4668d4` | 概览归位 + 深色白底修复 | `v101_dark` 6 条；门禁 24→25 |
| v102 | `8d513b1` | 来源/参考文献改下拉式多选 | `v102_msel` 8 条；门禁 25→26 |
| v103 | `88694a6` | 系统字段默认隐藏 | 5 处 `sys:true`；门禁 26→27 |
| v104 | `c2d36e2` | 「列」→「字段」；状态置前 | 六表 status 打头；门禁 27→28 |
| v105 | `c3a64b5` | 原生小组件清理 + 契约检查 | 三卡删除；`check-native` 10 项；门禁 28→30 |
| v106 | `e09fcd0` | 数据结构迁移框架（v1→v2） | `v106_migrate` 8 条；门禁 30→31；装机 3,823,624 B |
| v106.1 | `076c39f` | 断言闸门 | 形态 796 / 源码耦合 250；门禁 31→32 |
| v106.2 | `0f4461a` | Tauri 版本注入 | `__VERSION__` 占位 + `build --check` 校验；exe/安装包名 = 106.2.0 |
| v106.3 | `53cbae0` | 云同步 port9 清偿 | 104 条全绿；重新纳入 CORE + 快速门禁；门禁 32→33 步 |
| v107 | `5c657d0` | 更新检查（只提示） | 关于页手动 + 24h 静默；版本比较只比主版本；`v107_update` 8 条；门禁 33→34 步 |
| v130 | 50d0624 | Android 伴侣版 | 导出包装/UAT 夹具；移动筛选与卡片；SAF 导入导出；私有影子；签名 APK；UAT 通过（陈小莲 / HUAWEI MATE40 / HarmonyOS 4.2.0）；APK SHA `26DFFDC8…8AF009`；快速 51/51 + 全量 2/2 |
| v129 | 7ff5308 | 外观回 Notion | 删除流光玻璃皮肤与 blur，默认 notebook；浅色 Notion 令牌 |
| v128 | 6654d4a | 去全部侧卡 | 右侧辅助卡全删，主区全宽 |
| v127 | e155f85 | 主题页去侧卡 | 删除空主题侧栏，主题表全宽 |
| v126 | ae20b28 | 内容页去侧卡 | 删除待发布排期侧栏，主区全宽 |
| v125 | 34fc779 | 单入口与趋势 | 侧栏唯一快速新增；排期/数据多选；数据趋势视图；门禁 48 步 |
| v124 | 328f65e | 模块三批 | 勾选/系统日期、AI模型模块、主题关联、排期平台；迁移 v7；门禁 47 步 |
| v123 | 912dbd9 | 角色属性 | 模块改名、类别三选项、删除示例属性并清理关联；迁移 v6 |
| v122 | 37e8da1 | 粒度精简 | 专注统计、复盘趋势删除周粒度 |
| v121 | a1da8d1 | 任务日期顺序 | 开始日期 → 截止日期 |
| v120 | ba87bd9 | 系统字段与趋势 | 创建/更新时间、开始日期默认、系统字段只读右下角、关联归组、倒计时核心、筛选右移；趋势五域；门禁 45 步、CORE 14 |
| v119 | 5fedab2 | 复盘摘要修正 | 超时按今天截断；摘要测试 7 条；门禁 43 步 |
| v118 | d4bc668 | 字段体系 | 字段分类固定顺序/去拖动；门禁 42 步、CORE 15 |
| v117 | `49d740e` | 视图交互 | 画廊分组 / 筛选条右移 / 画廊倒计时 / 专注日周月年；门禁 41 步 |
| v116 | f0260b | 数据语义清理 | 周报删除/结局年报/关卡月报/习惯状态与视图精简/复盘摘要/迁移 v4；视图 61 |
| v115 | `8196a1e` | 习惯滴答式重构 | 清单默认视图；月历+统计+设置弹窗；月历补/取消打卡；视图 63→64；门禁 39→40 步 |
| v114 | `ce36ecc` | 系统字段归位 | 关联月报 sys:true + 旧列配置摘除 + 三个数据集系统字段排最后；v114_sysfield 6 条；门禁 38→39 步 |
| v113 | `83015d0` | 类型池集中到设置 | 设置新增「类型选项」三池同屏；移除模块页工具栏入口/弹窗；v113_types 9 条；门禁 37→38 步 |
| v112 | `cb65fd9` | 打卡记录 check 列 | 打卡记录表左列只读勾选（checkFixed，不产生 done 字段）；v108 11 条 |
| v111 | `19b04de` | 习惯频率扩展 | 7 种频率 + 条件字段 + 按频率过滤今日/矩阵/连续；每周 N 次配额；v111_freq 10 条；门禁 36→37 步 |
| v110 | `bf8cdaa` | 行动概览去打卡遗漏 | 行动页概览只留「今日待做行动/行动总数」；打卡/习惯三项归习惯页；v109_action 10 条 |
| v109 | `355022f` | 行动字段重排 + 倒计时 | 弹窗/表格默认列同序；所属属性→角色素质；倒计时派生列；门禁 35→36 步 |
| v108 | `3c20c07` | 习惯简化 + 打卡迁入 | 仪表盘打卡卡片化；打卡视图迁入习惯；档位/券池/周达标/阶梯移除；数据迁移 v3；门禁 34→35 步 |

## 5 · 年度维护

见 [`年度维护清单.md`](年度维护清单.md)（周/月/大版本三档）。
