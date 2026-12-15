# 私有 B 恢复设计（v130 基线）

- 状态：设计稿；旧凭据有效，运行被 Android/Windows Origin 的 CORS 阻塞
- 日期：2026-12-15
- 基线：`v130`（tag object `025bfce`, commit `40a1d64`，package `130.0.0`）
- 目标：在**不进入公开仓库、不发布到 GitHub**的前提下，用 v130 的旧 SDK/旧云配置恢复旧 WorkBuddy 账户同步
- 用户已明确：当前是设计阶段，**不处理数据迁移/回退兼容性**

## 1. 结论先行

设计上，v130 是正确基线：

```text
v130: 旧 SDK 0.1.4 + 真实旧 CLOUD_CFG + 邮箱登录 + 同步 UI + CSP 放行旧 endpoint
v131: 清空作者云配置（SDK 还在）
v136: 移除 vendor SDK
v136.4: local-only
```

运行验证结果（2026-12-15）：

```text
旧凭据：有效
  POST 带 x-wb-webapp-access-key → 400 INVALID_ARGUMENT（不是 401）
被拒绝：Android / Windows 打包 origin → CORS 403
```

因此本设计分成两层：

```text
设计层：按 v130 恢复私有 B
运行层：凭据有效，但必须补“原生 HTTP 传输”绕过浏览器 CORS
```

**当前运行层结论：B 被 CORS/Origin 阻塞，不是凭据吊销，也不是数据问题。**

## 2. 设计原则

1. v130 源码和产物只在**私有**分支/目录；不推公开仓库，不发 GitHub Release。
2. vendor SDK 和旧云配置不进入公开源码、公开源码包、公开构建产物。
3. 旧 SDK 固定 0.1.4，必须校验 SHA256；不升级、不从 CDN 动态拉取。
4. 登录、拉取、合并仍复用 v130 原流程，不新造同步协议。
5. 先验证旧凭据是否有效，再谈登录和数据。
6. B 只用于自用，不作为公开版本发布；许可证未确认前不对外分发。

## 3. 基线与历史事实

### 3.1 v130

从 tag `v130` 可确认：

```text
package.json version = 130.0.0
CLOUD_CFG 有真实 resourceId / endpoint / oauthRelayBaseUrl / publishableKey
CLOUD_SDK_URL = vendor/workbuddy-cloud-sdk/0.1.4/index.global.js
SDK 在根 vendor / Android assets / Harmony rawfile
Windows CSP connect-src 已包含旧 endpoint
邮箱验证码登录 + 同步 UI 完整保留
```

旧 SDK 文件可从历史恢复，SHA256 与历史清单一致：

```text
fd82877f6c3ac9836e604ad400ac5d84b26a39e98d1d871536781046a7ac3d27
```

### 3.2 后续版本为什么不能作基线

- v131：`c4d0e93` 清空作者云配置
- v136：`c11a2f7` 移除 vendor SDK
- v136.4：当前公开版本，local-only

### 3.3 已做过的私有 B 运行测试

用当前 v136.4 + 旧 SDK/旧配置构建私有 Android B 包：

```text
登录界面正常出现
裸 curl 不带 x-wb-webapp-access-key → 401 invalid_client（误测，不能作为凭据失效结论）
带旧 publishableKey 的请求 → 400 INVALID_ARGUMENT（旧凭据有效）
Android origin 的 CORS 预检 → 403
Windows tauri://localhost 的预检 → 204；http/https tauri.localhost → 403
旧 endpoint 根路径 403/501
```

CORS 允许的 Origin 只有：

```text
tauri://localhost
https://work-life-desk-01613.app.workbuddy.host
https://www.workbuddy.cn
```

Android 资产域 `https://appassets.androidplatform.net` 和 Windows Tauri 实际使用的 `http://tauri.localhost` 都被拒绝。
旧 v130 Android/Windows 打包壳同样会遇到这个 CORS；旧账户同步很可能只在 WorkBuddy 托管的 web origin 下成功过。

该测试包已删除，手机已恢复公开 v136.4。B 的下一步不是重签凭据，而是设计原生 HTTP 传输。

## 4. 私有工作区与密钥隔离

### 4.1 分支

```text
private-b/v130-b1     ← 从 tag v130 建；永不 push 公开仓
```

不要把私有分支、private tag 或携带 SDK/config 的提交推到 `chuxuezhe88/laidianzhixu`。

### 4.2 私有材料

```text
private-b/
  vendor/workbuddy-cloud-sdk/0.1.4/index.global.js
  vendor/workbuddy-cloud-sdk/0.1.4/SHA256.txt
  cloud-config.json        # 旧 CLOUD_CFG 的真实值
```

- `private-b/` 不进 git；本地私有目录或私有 key 管理。
- `cloud-config.json` 含 endpoint/resourceId/publishableKey/oauthRelayBaseUrl，不打印、不截图、不提交。
- 旧 v130 tag 本身包含这些内容；私有 checkout 也不要再复制到公开工作区。
- 公开仓库只保留占位配置和空 SDK 路径。

### 4.3 私有版本号

```text
私有版本：130.0.0-b1
私有 tag：b-private-v130-b1（仅本地/私有仓）
```

不要占用公开 tag `v130`，也不要生成公开 GitHub Release。

## 5. 私有构建流程

### 5.1 获取基线

```text
git worktree add ../laidian-b130 v130
```

在私有工作区中操作，公开 v136.4 工作区保持干净。

### 5.2 注入旧 SDK

- 从历史/私有材料恢复 `vendor/.../index.global.js`。
- 校验 SHA256 必须等于 `fd82877...`。
- 保留 v130 构建脚本的本地 vendor 复制逻辑。
- 构建后检查：

```text
根目录 vendor
Windows dist/vendor
Android assets/vendor
```

都应存在且哈希一致。

### 5.3 注入旧云配置

- 用 `private-b/cloud-config.json` 覆盖 `src/app/65-CLOUD_CFG.js` 中的四字段。
- `CLOUD_SDK_URL` 指向 `vendor/workbuddy-cloud-sdk/0.1.4/index.global.js`。
- 不把真实值写入公开 `CLOUD_CFG`。

### 5.4 Windows CSP

v130 已包含：

```text
https://work-life-desk-01613.app.workbuddy.host
https://www.workbuddy.cn
```

私有构建继续保留这两项，不扩大 `connect-src` 到任意来源。

### 5.5 产物

```text
dist-b-private/v130-b1/
  laidian-v130-b1.apk
  laidian-130.0.0-b1-x64-setup.exe
  SHA256SUMS
```

- 只放本地/私有存储，不上传 GitHub。
- 建议构建后校验 APK 内 `assets/vendor/.../index.global.js` 与配置存在。
- 建议关闭/绕过 v130 的公开更新提示，防止被提示升级到 v136.4 后丢失 B 同步入口。

## 6. 凭据门禁（已通过）

### 6.1 当前结果

```text
裸 curl 不带 x-wb-webapp-access-key → 401 invalid_client（缺凭据，误测）
带旧 x-wb-webapp-access-key → 400 INVALID_ARGUMENT
```

凭据有效；之前判定“吊销”是误测。

### 6.2 验证方法

- 认证请求必须带 SDK 的 `x-wb-webapp-access-key`，不能裸 curl。
- 用非法邮箱或非法 JSON 触发参数校验：
  - `401 invalid_client` → 凭据失效
  - `400 INVALID_ARGUMENT` → 凭据有效
- 不在构建过程自动发送 OTP。

### 6.3 运行时

- 只有真正 401 invalid_client 才显示凭据失效；
- 其他网络/CORS 错误用对应文案，不能混为凭据失效；
- CORS 错误（浏览器 fetch reject / 403 预检）应显示“当前 Origin 不被旧云允许”。

## 7. CORS / Native Transport（当前阻塞）

### 7.1 实测

```text
允许：tauri://localhost
      https://work-life-desk-01613.app.workbuddy.host
      https://www.workbuddy.cn
拒绝：http://tauri.localhost
      https://tauri.localhost
      https://appassets.androidplatform.net
```

### 7.2 Windows

v130 CSP 已放行旧 endpoint，但实际 Tauri WebView Origin 被云端 403。  
两条可行路线：

1. **Tauri HTTP 插件/自定义 command**：请求由 Rust 原生发出，不经过浏览器 CORS；旧 SDK 的 fetch 需通过 adapter/包装改走原生桥。
2. 禁止：把 CSP 放开为 `*` 并不能绕过服务端 CORS，不解决问题。

### 7.3 Android

Android 资产域被云端拒绝。需要：

```text
旧 SDK fetch → 包装成 WBCloud.request 原生桥
→ Android 原生 HTTP（OkHttp/HttpURLConnection）
→ 旧云端（原生请求无浏览器 Origin）
```

不能通过改 CSP 解决。

### 7.4 不可行路线

- 把页面托管到 `https://work-life-desk-01613.app.workbuddy.host`：没有该域名控制权。
- 直接回退 v130 APK/Windows 包：Origin 仍被拒绝。
- 只改 UI/错误文案：不能解决 CORS。

### 7.5 顺序

```text
凭据门禁（已过）
→ 原生传输适配
→ CORS 不再存在
→ 真实邮箱验证码登录
→ 拉取/合并
```

## 8. 旧登录与同步流程

沿用 v130 原流程：

```text
云同步卡片
→ 输入旧邮箱
→ 获取验证码
→ 输入验证码
→ 登录/注册
→ 首次同步
   ├─ 云端已有文档：暂不处理 / 采用云端 / 合并
   └─ 云端无文档：首次推送
```

设计阶段不处理：

```text
v130 与 v136.4 的数据模型迁移
旧数据兼容
回退后的数据完整性
```

但运行时仍应：

```text
登录成功后先只读拉取，让用户选择，不自动覆盖
```

## 9. 错误文案与状态

| 情况 | 文案 |
|---|---|
| 凭据 401 invalid_client | 旧云服务凭据已吊销，无法恢复旧账户同步 |
| 网络失败 | 网络不可用，稍后再试 |
| 验证码过期/错误 | 验证码错误或已过期 |
| 旧云端无文档 | 云端暂无数据 |
| 云端有文档 | 显示版本/记录数，要求选择首次同步方式 |
| 旧 SDK 加载失败 | 旧同步组件不可用（不显示“网络不可用”） |

## 10. 安全与合规

- 私有构建中保留 vendor SDK 与旧配置；公开仓库不得恢复。
- 旧 SDK 的再分发许可未在仓库声明；不对外分发私有包。
- 凭据/OTP/token 不进日志、不进截图、不进 `data`。
- 登录 token 按旧 SDK 行为停留在会话存储；退出登录应清理。
- 旧云服务由 WorkBuddy 控制，随时可能再次变更；没有 SLA。
- 若未来要公开 B，必须先解决 SDK 许可与安全评估，不能直接从私有构建拷贝。

## 11. 验收与门禁

### Gate 0：凭据与网络

- 凭据：**PASS**（带旧 key 的请求返回 400，不是 401 invalid_client）
- CORS：**FAIL**（Android/Windows 打包 Origin 被 403）
- 结论：直接用 v130 打包版不能恢复 B；必须先做原生 HTTP 传输

## 11.1 原生传输设计

```text
旧 SDK fetch
  → 包装 window.fetch（仅拦截旧 endpoint）
  → WBCloud.request(method,url,headers,body)
      Windows: Tauri HTTP 插件 / Rust command
      Android: 原生 HTTP bridge（OkHttp/HttpURLConnection）
  → 旧云端
```

### 原则

- 仅对旧云端 endpoint 使用原生桥；其他 URL 保持原 fetch。
- 原生请求带旧 `x-wb-webapp-access-key`；不带被拒绝的浏览器 Origin。
- 不修改旧 SDK 的业务逻辑；只替换传输层。
- 原生桥只允许旧 endpoint；不开放任意 URL。
- 响应原样返回给 SDK（状态码/JSON/错误）。
- Windows 私有构建使用已放行 endpoint 的 CSP；Android 不变。
- 需要增加一条测试：Android/Windows 原生桥能拿到旧云端 `400/200`，不再出现 CORS 403。

### 代价

- 这一步超出 v130 原样回退，属于私有 B 的额外传输适配。
- Windows 需要 Tauri HTTP 插件或 Rust command；Android 需要原生 bridge。
- 仍然依赖 WorkBuddy 旧云服务与旧凭据，长期不可控。

### Gate 1：私有构建

- SDK 哈希一致
- 私有配置生效
- 产物没有进入公开仓库/公开 Release
- APK/EXE 签名可安装

### Gate 2：登录

- 旧邮箱能收到验证码
- 验证码登录成功
- 错误凭据/过期/限流提示正确

### Gate 3：同步

- 首次拉取显示选择，不自动覆盖
- 云端有数据、云端无数据两条路径
- 旧账户的旧文档能拉取

### Gate 4：双端

- Windows + Android 登录同一旧账户
- 一端修改，另一端拉取
- 断网/退出登录不阻塞本地

**当前状态：凭据层通过；CORS 阻塞；两个旧邮箱登录成功但旧云端 `wb_sync_docs` 均无文档。**

旧数据探测结果：

```text
3985293754@qq.com      verify 成功，session 成功，doc exists:false
15280879007@163.com    verify 成功，session 成功，doc exists:false
两个邮箱 isExistingUser 均为 false
```

因此即使补上原生传输，B 也只能做**未来新同步**，不能恢复旧数据。

## 12. 待确认

1. 之前旧账户同步是在 **WorkBuddy 托管网页**（https origin）里用的，还是在 Windows/Android 安装版里用的？
2. 是否接受为私有 B 增加**原生 HTTP 传输层**（Windows Tauri 插件/command + Android bridge）？
3. 私有 B 计划只做 Windows，还是 Windows + Android 都要？
4. 如果原生传输也做好，旧云端是否仍保留你的账户/文档？

如果第 4 个答案是“无法确认”：可以继续做传输原型，但登录/拉取仍未验收。
