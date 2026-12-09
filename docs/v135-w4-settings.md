# v135 W4 设置与联动

> 状态：已实现，待平台 UAT  
> 版本线：v135 WIP

## 已实现

### 设置

提醒页新增：

```text
后台提醒      开 / 关
开机启动      开 / 关（Windows）
当前状态      通知/精确闹钟/托盘/开机启动
[刷新]
```

### 权限状态

- Android：`WBNotify.status()` 返回通知权限、精确闹钟权限
- Windows：`get_autostart` 返回系统实际开机启动状态
- Web：显示“仅应用内提醒”
- 状态读取失败不崩溃

### 联动

- 后台提醒关闭：
  - Android 取消原生闹钟
  - Windows 关闭后不再隐藏到托盘
- 系统通知关闭：
  - 取消后台调度（后台提醒依赖系统通知）
- 数据保存：
  - Android 重写原生快照 + 重排
  - Windows 托盘模式由状态命令同步
- 提醒设置变化：
  - 重排 / 取消
  - 刷新状态显示

### 旧数据

`reminderBackground` / `reminderAutostart` 默认 `0`；旧数据升级后不会自动开启后台提醒。

## 验证

| 项 | 结果 |
|---|---|
| `check-src` | 10/10 |
| 数据断言 | 1456/0 |
| 快速门禁 | 待复跑 |
| `cargo check` | 通过 |
| Android `assembleDebug` | 通过 |
| 真机/桌面 UAT | 待做 |

## 未做

- W5 全量测试
- W6 版本发布
- 隐藏 WebView 定时器若被节流，需 Rust 定时器兜底
