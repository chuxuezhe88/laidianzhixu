# v135 W5 测试报告

> 状态：W5 完成；v135 已发布  
> Release：https://github.com/chuxuezhe88/laidianzhixu/releases/tag/v135
Tag commit：fb5ba8a（历史清理后）
历史清理：vendor SDK 路径已从所有分支/tag 重写移除

## 1. 自动项

| 项 | 结果 | 证据 |
|---|---|---|
| 全量门禁 | PASS | 2/2，973 秒 |
| 快速门禁 | PASS | 54/54 |
| 数据断言 | PASS | 1456/0 |
| check-src | PASS | 10/10 |
| 源码/安装包安全 | PASS | 无 SDK / 旧 AppID |
| 公开仓 CI / Pages | PASS | f08dd4a |
| Android assembleDebug | PASS | 成功 |
| Windows cargo check | PASS | 成功 |
| Windows release 构建 | PASS | 签名 Valid |
| Windows 启动 smoke | PASS | 进程正常存活 |

## 2. Android 模拟器实测

设备：`Pixel_10a` / Android 17 / `emulator-5554`  
调试包：`app-debug.apk`

### 已验证

- WBNotify 桥存在
- 授予通知权限后：`notification: true`
- 授予精确闹钟权限后：`exact: true`
- 通过桥写入快照并设置 45 秒后闹钟
- `dumpsys alarm` 出现：

```text
RTC_WAKEUP ... com.xiren.worklife
tag=*walarm*:com.xiren.worklife/.ReminderReceiver
```

- 到点后通知栏出现：

```text
pkg=com.xiren.worklife id=7304
android.title=行动提醒
android.text=今天有 1 个行动到期
```

这证明：

```text
快照 → AlarmManager → ReminderReceiver → 系统通知
```

链路在 Android 17 上实际跑通，不只是编译通过。

### 重启重排：已用 JobScheduler 保底通过

- 华为仍拦截 `BOOT_COMPLETED`（允许自启动后也无 `ReminderReceiver` 闹钟/日志）
- 新增 `JobScheduler.setPersisted(true)` 保底，job 7306
- 重启前：

```text
JOB #u0a441/7306: com.xiren.worklife/.ReminderJobService
PERSISTED
Minimum latency: +11h24m
```

- 重启后：

```text
JOB #u0a441/7306 ... PERSISTED
Delay=+11h21m
```

- 强制运行 job 验证服务：

```text
cmd jobscheduler run -f com.xiren.worklife 7306
I/WB.Reminder: job start
I/WB.Reminder: job scheduled delay=...
```

- 结论：AlarmManager 精确路径在华为重启后仍丢失，但 persisted JobScheduler 恢复；通知去重由原生 `last_posted_date` 保证。

### 仍未验证

- 09:00 真实到点（用近时测试 + 强制 job 代替）
- 从最近任务划掉应用后的触发
- 厂商省电/白名单场景
- 用户强行停止后的行为
- 通知权限拒绝的 UI 降级

## 3. Windows 未完成 UAT

### Windows 启动对照（最终结论）

| 二进制 | 结果 |
|---|---|
| 已安装 v134（历史发布产物） | 正常，UIA 主界面 111 个节点 |
| 本地源码构建的 v134，直接从 E:\harness 运行 | 失败，WebView2 0x800700AA/0x8000FFFF |
| 同一本地 v134 二进制复制到安装目录 | 正常 |
| 完整 v135 复制到安装目录，全新缓存 | 正常，UIA 主界面 111 个节点 |

依赖版本一致：

```text
tauri 2.13.0
wry 0.58.2
tauri-runtime-wry 2.13.0
webview2-com 0.39.1
tao 0.38.0
```

结论修正：

```text
不是 v135 功能代码
不是 v135 版本号
不是 Tauri/wry/webview2-com 版本
不是插件/托盘
不是 Cargo.lock 差异
```

根因是测试环境：从 `E:\harness` 工作区直接运行 exe 时 WebView2 创建失败；复制到正常安装目录后同一二进制可启动。此前基于 E: 路径的插件/托盘二分结果全部作废。

### 根因：E:\harness 是 Low Integrity

实测：

```text
E:\harness\...\worklife.exe
Mandatory Label\Low Mandatory Level:(I)(NW)
```

同一份 `whoami-test.exe`：

```text
E:\harness 运行 → Low Mandatory Level
C:\Temp 运行   → Medium Mandatory Level
```

原因链：

```text
E:\harness 文件带 Low Integrity 标签 + DENY 项
→ 从该目录启动的进程是 Low Integrity
→ WebView2 无法正常访问/创建用户数据环境
→ 0x800700AA / 0x8000FFFF
```

同一二进制复制到：

```text
C:\Users\cxl\AppData\Local\来点秩序
C:\Users\cxl\AppData\Local\Temp\...
```

进程变成 Medium Integrity，应用正常启动。

因此：

```text
不是 v135 代码
不是版本号
不是 Tauri/wry/webview2-com
不是插件/托盘
不是 Cargo.lock
不是 WebView2 运行时损坏
```

是 Windows UAT 测试方式错误：**不能直接从低完整性工作区运行 exe 做 WebView2 验收**。

### Windows UAT 已通过项

单实例：

- 安装目录下启动第二个实例
- 第二进程自动退出
- 原进程保留

后台关闭：

- 通过 CDP 开启后台托盘模式
- 向 Tauri 主窗口发送 `WM_CLOSE`
- Tauri 窗口 `IsWindowVisible=false`
- `worklife.exe` 仍存活
- 符合“关窗隐藏到托盘”

托盘菜单：

- 用户截图确认系统托盘菜单存在：
  - 打开工作台
  - 立即检查提醒
  - 退出
- 点击“退出”后实测：

```text
worklife.exe count = 0
```

- 托盘退出真正结束进程

托盘「立即检查提醒」：

- 通过 CDP 注入 `reminder-check` 监听器并清零计数
- 页内自测 emit：`count=1`，监听器有效
- 用户实际点击托盘菜单后：

```text
window.__reminderCheckCount: 0 → 1
window.__lastReminderCheck: 1796885441152
```

- 托盘菜单事件确实到达页面

开机启动：

- `set_autostart(true)` → 注册表出现：

```text
来点秩序 = "C:\Users\cxl\AppData\Local\来点秩序\worklife.exe" --hidden
```

- `get_autostart` → `true`
- `set_autostart(false)` → 注册表项移除，`get_autostart` → `false`
- 再次开启 → 注册表项恢复
- 插件开关双向通过

托盘「打开工作台」：

- 用户实测：点击托盘菜单「打开工作台」后主窗口恢复
- 托盘菜单的打开动作通过

### Windows UAT 未完成项

无（核心托盘/开机启动项已通过）。

Windows release 能构建、签名、启动；托盘菜单、打开、退出、立即检查、单实例、开机启动、09:00 隐藏通知均已确认。

### 启动失败可读提示 + 缓存修复

已实现：

- Tauri `build()` 错误捕获
- 启动/WebView2 panic 钩子
- 原生 MessageBox 可读提示
- `--repair-cache` 应急入口
- 修复只改 `EBWebView`，不碰数据文件

验证结果：

- 隔离 `EBWebView` 后应用可正常启动
- 启动提示对话框能弹出
- **自动改名修复在本机测试环境返回 AccessDenied**
  - `fs::rename`、`cmd move`、PowerShell `Move-Item` 在应用进程内都被拒绝
  - 用普通 PowerShell 手工改名可以成功
  - 说明当前测试进程的令牌/沙箱权限与应用预期不一致，或缓存目录仍被占用
- 失败分支已改为可操作路径：
  - 弹出“自动重建没有成功”
  - 询问是否打开缓存所在文件夹
  - 用户手动把 `EBWebView` 改名为 `EBWebView.bak`
  - 不删除、不覆盖数据文件
- 已用受控 `EBWebView\lockfile` 锁触发完整链路并验证：
  - 第一层“是”
  - 自动 rebuild 失败
  - 第二层手动提示出现
  - 点“是”打开缓存文件夹
- 自动修复仍未确认通过，但手动回退已可操作


### 09:00 过夜实测（通过）

- 临时行动：`UAT 过夜提醒测试`（id `uat-reminder-20261210`）
- 截止日：`2026-12-11`
- 父任务：`登录接口联调`（进行中）
- 提醒设置：行动提醒开 / 系统通知开 / 后台提醒开
- 应用隐藏在托盘，进程存活过夜
- 2026-12-11 09:00 用户实际收到 Windows 提醒
- 临时行动已从数据文件中删除（3 → 2 条）
- 结论：隐藏状态下的 09:00 通知通过

## 4. Android 真机候选安装

设备：`UJN0220C08017270` / OCE-AN10 / Android 12

- 原版本：`134.0.0` / `1340000`
- 候选版本：`135.0.0` / `1350000`
- 同一签名证书覆盖安装（`adb install -r`）
- `firstInstallTime` 保持 `2026-12-03 11:59:13`
- 应用启动后进程存活，无 FATAL
- 已通过临时可调试构建在手机上开启后台提醒
- 手机实际排入 `ReminderReceiver` 闹钟
- 近时测试通知实际到达（`id=7304`）
- 测试后已换回非调试 release 构建并覆盖安装
- 数据与设置保留；应用启动正常；release 无 WebView 调试入口

候选 APK SHA256：

```text
2DB91A77C2D3126E2A9EA70E026DB25A4707B2199E6F8705A896AB8F34731893
```

仍待用户确认：

```text
09:00 / 退后台 / 重启手机后的后台提醒
```

## 5. 结论

```text
自动测试：通过
Android 闹钟→通知：模拟器 + 真机均通过
Android 重启重排：JobScheduler persisted 保底通过（AlarmManager 在华为重启后丢失）
Windows 托盘：未验证
Windows 启动修复：提示可用，自动修复未验证（AccessDenied）
```

W5 不能标记完成。下一步必须做平台 UAT，尤其是：

1. Android 重启后闹钟是否存在
2. Windows 关窗/托盘/开机启动
3. 隐藏 WebView 09:00 是否触发
