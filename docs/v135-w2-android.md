# v135 W2 Android 后台提醒

> 状态：已实现，待真机 UAT  
> 版本线：v135 WIP；未升版本、未发布

## 已实现

### JS 快照与调度

- `reminderSchedulePayload()`：只带未关闭、有截止日的行动 + 任务状态
- `reminderScheduleSync()`：
  - 后台提醒关闭 → `WBNotify.cancel()`
  - 开启 → `WBNotify.setSchedule(payload, nextAt)`
- 启动、保存、提醒设置变化时同步
- 后台开关要求：行动提醒 + 系统通知 + 后台提醒

### Android 原生

- `ReminderAlarm`：SharedPreferences 快照 + AlarmManager
- 精确闹钟权限检查；拒绝时 `setWindow` 15 分钟窗口
- `ReminderReceiver`：到点从快照计算候选并通知，发完排下一天
- `BootReceiver`：BOOT_COMPLETED 后重排
- `POST_NOTIFICATIONS` / `SCHEDULE_EXACT_ALARM` / `RECEIVE_BOOT_COMPLETED`
- 通知点击回到 MainActivity

### 设置

新增：

```text
后台提醒   开 / 关（默认关）
```

## 验证

| 项 | 结果 |
|---|---|
| JS 调度测试 | 6/6 |
| 快速门禁 | 54/54 |
| Android `assembleDebug` | 通过 |
| 真机后台/重启/权限 | 待做 |

## 已知限制

- 用户强行停止应用后，Android 不允许闹钟触发
- 厂商省电策略可能延迟
- 后台只读最后一次落盘的快照
- 应用长时间不打开，快照可能陈旧

## 未做

- W3 Windows 托盘
- W4 设置状态与更完整的联动
- 真机 UAT
