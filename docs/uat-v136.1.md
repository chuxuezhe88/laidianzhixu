# v136.1 热修验收：小组件快照

> 状态：用户已签字（2026-12-14）

## 修复

- widgetSnapshot 使用 liveRows(data.habit.defs)，不再把字符串传给 liveRows
- 小组件快照异常会进入错误留痕，不再完全静默
- 原生提醒增加 skip/post 日志，便于真机定位

## 验证

| 项 | 结果 |
|---|---|
| widgetSnapshot 单测 | PASS |
| 快速门禁 | PASS 54/54 |
| 全量门禁 | PASS 2/2，943 秒 |
| Android release | PASS 136.1.0/1360100，签名有效 |
| 真机小组件 | 修复后已显示数据（09:16 截图） |

## 补充诊断

- 09:00 闹钟实际触发并重排；原生快照含 dueDate 2026-12-15、父任务进行中
- 强制运行 JobScheduler 7306 后系统通知成功（id=7304，行动提醒）
- 新增 WB.Reminder skip/post 日志，下次真实触发可定位是否被 last_posted/无候选拦截
- 手机当前安装的是诊断用 release-key debug 包，需解锁后恢复 136.1 release APK

## 候选资产

```text
APK EDA3778DD8F82E64835A345EB10A54970D9C04739C75BAF78E1B0418B73BFE92
Windows 52DCEC02E2ED306D6012EDB9519F8C5CEF2A3C03C29D84D798A882882EE2F77A
Source 见 Release SHA256SUMS
```

## 签字

- [ ] 通过


设备/系统：huaweimate40 OCE-AN10/HarmonyOS4.2.0
日期：2026/12/14
签字：chuxuezhe88

> 签字后才 tag / Release。
