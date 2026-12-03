# 归档区（计划中）

本目录用来放**已结束 / 已删除模块 / 暂缓**的一次性文档。当前尚未迁入——因为代码注释与部分专题文档仍按 `docs/` 根路径引用它们，迁移会一起改。

## 计划迁入的文档（与 GitHub 脱敏同批）

| 类别 | 文档 |
|---|---|
| 一次性评估 / 方案 | `工程评估-2026-11-18.md`、`工程评估-2026-11-20.md`、`工程整改-2026-11-18.md`、`开发方案-2026-11-20.md`、`开发计划.md` |
| 设计稿 / 拆解 | `人生游戏化-11页结构设计稿-v1.md`、`-v2.md`、`页面结构与交互设计-v1.md`、`界面分布架构改造-设计稿.md`、`习惯增进-设计方案.md`、`Notion八表-当前架构可行性对照.md`、`Notion属性体系解析-可复用设计架构.md`、`四核心定位-迁移裁决与同步架构.md`、`明月的女儿-设计架构拆解.md`、`火山的女儿-设计架构拆解.md` |
| 已删模块 | `PRD-Billing.md`、`ARCH-Billing.md`、`PRD-Reminder.md` |
| 移动端（暂缓） | `PRD-Android.md`、`PRD-HarmonyOS.md`、`协议v2-小组件快照-规格.md`、`ARCH-Widget-Bridge.md`、`手机端开发文档.md` |

## 迁移时要同步改的地方

- `native/android/README-android.md`、`native/harmony/README-harmony.md` 与相关 Kotlin/ArkTS 注释里的 `docs/ARCH-Widget-Bridge.md`、`docs/PRD-*.md` 路径
- `_qa/mobile_matrix.js` 的 `DOC` 常量（它生成 `docs/手机端开发文档.md`）
- `docs/开发文档.md` 的文档地图（如果那时还保留）

## 不迁入

- `architecture.md` / `testing.md` / `release.md` / `roadmap.md` / `README.md`
- `变异套件体系.md`、`年度维护清单.md`、`BUILD-CHECKLIST.md`、`RELEASING-Windows+HarmonyOS.md`、`MODULE-CHECKLIST.md`、`PRD.md`、`PRD-Windows.md`、`Windows端设计方案.md`
