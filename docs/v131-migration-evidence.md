# v131 Android origin 迁移验证

日期：2026-12-03  
目的：确认 v130 → v131 修改 WebView origin 后，v130 的数据能从 Android 私有影子恢复。

## 结论

**通过。**

## 测试包

| 包 | SHA256 | 说明 |
|---|---|---|
| v130 测试包 | `1A67A0F1785236810058FAC11CE59A150D61BA78F4751D62F8ED6431C2B22D90` | v130 debug APK，用 release keystore 重签，便于写入唯一标记 |
| v131 测试包 | `524767AD7BAA867868A47C050F4E9E06710162FB99DFC5691FD4975B99CDC447` | v131 release，`versionCode=1310000 / versionName=131.0.0` |

## 验证结果

- v130 origin：作者云端域名
- v131 origin：`appassets.androidplatform.net`
- v130 写入唯一标记：`v130-ORIGIN-MARKER`
- 覆盖安装 v131 后：
  - 新 origin 的 localStorage 只有 `wb_xiren_devid_v1`
  - 应用名和私有影子均恢复为 `v130-ORIGIN-MARKER`
  - 没有回到初始库

真实设备上另做了一次生产包升级：v130 中创建的唯一笔记在覆盖安装 v131 后仍存在，且 v131 导出的 JSON 包含该笔记。真实数据、设备标识和导出 JSON 均不进入公开仓库。

## 限制

- 测试包是 v130 debug 重签，不是生产 v130 release APK；生产包唯一标记由用户在真实设备上完成。
- 正式发布前仍应保留“v130 创建数据 → 覆盖 v131 → 数据仍在”的用户验收记录。
