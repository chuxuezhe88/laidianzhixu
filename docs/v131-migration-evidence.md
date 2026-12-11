# v131 Android origin 迁移验证

日期：2026-12-03  
目的：确认 v130 → v131 修改 WebView origin 后，v130 的数据能从 Android 私有影子恢复。

## 结论

**通过。**

## 测试包

| 包 | SHA256 | 说明 |
|---|---|---|
| v130 测试包 | `1A67A0F1785236810058FAC11CE59A150D61BA78F4751D62F8ED6431C2B22D90` | v130 debug APK，用 v130 产品相同的 release keystore 重签，便于用 CDP 写入标记；页面代码与 origin 仍是 v130 |
| v131 测试包 | `524767AD7BAA867868A47C050F4E9E06710162FB99DFC5691FD4975B99CDC447` | v131 release，`versionCode=1310000 / versionName=131.0.0` |

签名证书：`dcd411702ca29ab7c29f19f005a0ddcdf212452215168416b9b9dc1beafc53b5`

## 步骤与证据

1. 安装 v130 测试包。
2. 启动，origin 为：
   `https://work-life-desk-01613.app.workbuddy.host`
3. 通过 QA API 写入标记：
   `data.settings.name = "v130-ORIGIN-MARKER"`
4. 点击任务勾选触发保存。
5. 确认私有影子内容：
   - `settings.name = "v130-ORIGIN-MARKER"`
   - `dev.tasks = 3`
6. 直接覆盖安装 v131 release（同签名，`versionCode` 从 1300000 升到 1310000）。
7. 启动 v131，确认：
   - 新 origin：`https://appassets.androidplatform.net`
   - 侧栏应用名：`v130-ORIGIN-MARKER`
   - 私有影子应用名：`v130-ORIGIN-MARKER`
   - `localStorage` 只存在新的 origin 键（`wb_xiren_devid_v1`），旧 origin 本地数据不可见
   - 数据通过 `nativeShadowRead` 恢复

## 补充：真实 v130 生产包验证

2026-12-03 又用生产包做了一次升级：

- 安装 v130 生产包：`dist/v130/来点秩序-v130.apk`，SHA256 `26DFFDC8CF1A206574E7F5FA7944F945BA382B8E6C661F64F86C40A8CB8AF009`
- 在首页把“今日行动”的待办勾成完成（列表从 1 条变为 0 条）
- 覆盖安装 v131：`dist/v131-upgrade-test.apk`，SHA256 `524767AD7BAA867868A47C050F4E9E06710162FB99DFC5691FD4975B99CDC447`
- 安装后 `versionCode=1310000 / versionName=131.0.0`
- 首页仍显示 0 条待办，未回到 v130 的 1 条初始状态

![生产包升级](<../shots/v131-production-upgrade.png>)

限制：生产包关闭 WebView 调试，无法读取 `data.settings.name` 做字符串标记；本次用可观察的完成态验证数据没有被初始数据覆盖。更严格的唯一字符串标记由上一节“重签 debug 测试包”证明。两者合起来覆盖“origin 改变后影子恢复”和“真实生产包覆盖升级不回到初始库”。

## 真实手机验证（用户本人执行）

设备：HUAWEI Mate 40（OCE-AN10）/ HarmonyOS 4.2.0。

证据时间线：

- 12月2日：应用内“关于”显示版本 `v130`（截图 `shots/v130-about-evidence.jpg`）
- 12:01：用户确认此时手机安装的是 v130；知识库中已存在笔记 `V131-MIG-20261203-A`，共 3 条笔记，记录总数 59
- 12:02：应用内“关于”显示版本 `v131`
- 12:03：导出的 JSON 为 `appVersion: "v131"`、`exportVersion: 1`、`schemaVersion: 7`
- 导出的 JSON 中仍包含该笔记：
  - `title: "V131-MIG-20261203-A"`
  - `body: "v130 生产包唯一迁移标记"`

![v130 关于页](<../shots/v130-about-evidence.jpg>)

说明：

- 安装时华为安装器没有显示“更新”字样，只显示“安装/继续安装”；这是本地 APK 安装器的文案差异，不代表全新安装。
- 同包名、同签名、`versionCode` 从 1300000 升到 1310000；升级后 v130 创建的笔记仍在，证明是覆盖升级且数据未丢。
- 真实导出 JSON 含有个人数据，仅保存在本机/私有通信中，不纳入公开仓库。

## 验收豁免（2026-12-03）

用户明确接受当前时间线证据作为迁移验收：

- v130“关于”截图（12月2日）
- 用户确认 12:01 时手机安装的是 v130
- 12:01 已存在唯一笔记 `V131-MIG-20261203-A`
- 12:02 显示 v131
- v131 导出 JSON 包含该笔记标题和正文

用户确认**不再要求** v130 版本与唯一笔记同屏，也不再要求提供 v130 导出 JSON。该豁免只适用于本次 v131 迁移验收，不改变后续版本对真实生产升级证据的要求。

## 说明与限制

- v130 测试包是 **v130 debug 重签**，不是生产 v130 release APK；但页面代码、CLOUD_CFG、ASSET_HOST 和影子写入逻辑与 v130 相同，因此迁移路径有效。
- 生产 v130 升级已做一次可观察状态验证；正式 v131 发布前，用户 UAT 仍应亲自在真实手机上重复“安装 v130 → 产生数据 → 覆盖 v131 → 数据仍在”。
- 如果正式 v130 生产包升级失败，应先停止 v131 发布，不得用本测试结果代替用户现场验证。
