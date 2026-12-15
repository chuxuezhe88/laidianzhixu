# v136.3 小组件自动刷新验收

> 状态：用户已签字（2026-12-15）

## 修复

- 原生 WidgetProjector 从 wb_data_shadow 重算今日统计
- TIME_SET / TIMEZONE_CHANGED / DATE_CHANGED 触发投影
- 每日 00:00:05 闹钟保底
- BOOT_COMPLETED / Widget onUpdate 触发投影
- 保存顺序改为先写影子再推快照；新增 shadow_ok
- 影子缺失/损坏/失败时保留旧快照，不伪造新日期统计

## 验证

| 项 | 结果 |
|---|---|
| JS 夹具测试 | PASS（含原生夹具对账） |
| Android 投影单测 | 手工 JUnitCore PASS 2/2（Gradle test worker 本机环境异常） |
| 快速门禁 | PASS 54/54 |
| 全量门禁 | PASS 2/2，1011 秒 |
| 真机日期变更 | PASS：改到 2026-12-16 08:59，未打开 App，组件不再显示“截至”，日期/统计已按新日期投影 |

## 真机实测

- 自动时间关闭后改到 2026-12-16 08:59
- 没有打开 App，桌面组件仍是“行动 2 项 · 任务 0/2 / 习惯 0/2 · 3 天内 4 条”
- 组件 foot 只有“刚刚”，没有“截至 12-15”，说明快照已按当前日期重算
- 09:00 提醒仍正常发出，id=7304
- 下一次零点补底已排 2026-12-17 00:00:05

## 候选资产

```text
APK 846AE8F8A708FDD8309795FD754494DD47C48AED5ED2DF0530D8111534FC8527
Windows CC05D8D67A1F1E86A07AE97658AD079B38D375B9E6928BB614F59683A282F73F
Source 见 Release SHA256SUMS
```

## 签字

- [ ] 通过

设备/系统：huaweimate40 OCE-AN10/HarmonyOS4.2.0
日期：2026/12/15
签字：chuxuezhe88
