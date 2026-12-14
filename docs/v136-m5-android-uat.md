# v136 M5 Android UAT

> 设备：`emulator-5554`（Android 17，1080×2400）  
> 构建：`136.0.0` debug / release
> 日期：2026-12-14

## 1. 数据集增删改矩阵

自动化通过 WebView QA API + 实际 DOM 新建/编辑/删除：

| 数据集 | 结果 |
|---|---|
| action | PASS |
| note | PASS |
| qa | PASS |
| task | PASS |
| collection | PASS |
| mediaplatform | PASS |
| idea | PASS |
| mplan | PASS |
| mstat | PASS |
| source | PASS |
| level | PASS |
| habit | PASS |
| achieve | PASS |
| ending | PASS |
| quality | PASS |
| topic | PASS |
| aimodel | PASS |
| monthly | PASS |
| yearly | PASS |
| pomodoro | PASS |
| habitlog | 打卡开/关（不新增独立记录，符合模型） |
| daily | 按日期复用日报（已有则打开），不产生重复日报 |
| release | v135 无页面，跳过 |

每个通过的数据集都验证了：

```text
新建 → 计数 +1
编辑 → 数据字段变化
删除 → 记录消失、计数回到基线
```

测试记录均以 `M5-UAT-` 标识，结束后已清理，未留下测试数据。

## 2. 强杀与持久化

操作后强制停止应用并重新启动：

```text
action = 2
task = 3
daily = 2026-12-13 / 2026-12-14
页面残留 M5-UAT = 0
```

数据由 WebView localStorage + 原生影子保存，重启后仍在。

## 3. SAF 导入/导出

M3 已在同一模拟器实测：

```text
导出：保存成功，23,344 bytes，合法 JSON
取消导出：提示已取消导出
导入：预览 → 覆盖导入成功
重启后记录数保持
```

## 4. 通知与后台

### 通知

```text
POST_NOTIFICATIONS 已授权
SCHEDULE_EXACT_ALARM 已授权
测试通知发送成功
NotificationRecord id=7304
channel=action_reminders
title=行动提醒
```

### 后台提醒

开启系统通知 + 后台提醒后：

```text
RTC_WAKEUP Alarm:
com.xiren.worklife/.ReminderReceiver

JOB #u0a246/7306:
com.xiren.worklife/.ReminderJobService
PERSISTED
```

精确闹钟和 persisted JobScheduler 保底链路都存在。

## 5. 桌面小组件

```text
Provider:
com.xiren.worklife.TodayWidgetProvider
已注册

SharedPreferences wb_widget.xml:
snapshot 已写入
```

快照内容包含日期/时间/today 字段。  
本次模拟器没有在桌面实际放置卡片，因此验证到“Provider 注册 + 快照落盘”，未做 Launcher 视觉验收。

## 6. 结论

```text
数据集写入矩阵：20 PASS / 0 FAIL（habitlog 按打卡验证，daily 按日期复用，release 无页面）
强杀持久化：PASS
SAF 双向：PASS（M3 实测）
通知：PASS
后台闹钟/JobScheduler：PASS
小组件 Provider + 快照：PASS
```

## 7. 未覆盖

- 真实手机（模拟器代替）
- Launcher 上实际添加小组件后的视觉/刷新
- 明早 09:00 真实触发等待
- release 签名包最终安装验收（M6）
