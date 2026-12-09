# v135 W0 基线验收（v134）

> 基线版本：v134  
> 公开 commit：`b3608b9`  
> 目的：先确认 v134 的真实行为，再决定 W1 调度层的输入/输出。

## 1. 基线事实

### 应用内提醒

v134 已有：

- 首页提醒条
- 设置 → 提醒
- 行动候选口径
- 同一天去重
- 关闭提醒条只影响当天 UI

### 系统通知

v134 已有：

- Android `WBNotify` 桥
- Windows `notify_action` 命令
- 通知权限请求
- 测试通知按钮

### 关键缺口

v134 **没有后台调度**：

- Android 没有 AlarmManager / Receiver / BOOT_COMPLETED
- Windows 没有托盘常驻 / 开机启动
- 应用关闭后 09:00 不会触发
- 下次打开靠 `reminderTick` / boot 补提醒

### 设置基线

```text
reminderOn: '1'
reminderSystem: '0'
REMINDER_HOUR: 9
REMINDER_LS_KEY: wb_action_reminder_v1
```

## 2. 基线验证

已确认：

| 项 | 结果 |
|---|---|
| v134 Release | `v134` 已发布 |
| 源码版本 | `134.0.0` / `v134` |
| 提醒纯函数 | `test/reminder.test.mjs` 3/3 |
| 首页提醒条 | `test/reminder-ui.test.mjs` 1/1 |
| 快速门禁 | 54/54 |
| 全量门禁 | 2/2，577 秒 |
| CI / Pages | success |
| UAT | 已签字 |

## 3. W1 输入/输出

W1 只新增纯调度层：

输入：

- 当前时间
- 当前数据
- 提醒状态

输出：

- 当天候选
- 是否应触发
- 下一次 09:00
- 汇总数据

不包含：

- Android AlarmManager
- Windows 托盘
- 任何原生权限
- 任何网络

## 4. W1 验收

- 08:59 的下一次提醒 = 当天 09:00
- 09:00 的下一次提醒 = 次日 09:00
- 23:00 的下一次提醒 = 次日 09:00
- 跨月/跨年正确
- 无候选 → 不触发
- 当天已通知 → 不触发
- 次日重新触发
- 候选口径与 v134 一致
