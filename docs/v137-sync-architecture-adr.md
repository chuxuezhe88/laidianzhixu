# ADR-137：云同步架构决策（Proposed）

- 状态：**Accepted — 采用选项 A（自建同步网关）**（2026-12-15）
- 日期：2026-12-15
- 关联：v137；`docs/四核心定位-迁移裁决与同步架构.md`；`docs/开发计划.md` S1/S2/S4
- 约束：先决策，不写同步代码；不把 vendor SDK 或任何密钥放回源码

## 1. 背景

v136 安全清理后，公开源码已移除 WorkBuddy vendor SDK：

```text
CLOUD_SDK_URL = ''
CLOUD_CFG.resourceId / endpoint / publishableKey 为空
syncConfigured() = false
```

因此当前状态不是“同步有 bug”，而是：

```text
本地读写：可用
同步合并算法 / 冲突 UI / port9 回归：保留，且可测
真实云同步：明确停用
```

`docs/roadmap.md` 原先把“同步可靠性（port9 清偿 + 大文档双端测试）”列为第 2 项，但 port9 现在已通过；真正缺的是**传输/认证/云端存储**这一层。

同时，v136 后的应用定位仍是 local-first：

- 无网络、无账号、无 SDK 必须能启动和读写；
- 同步是增量层，不能拖住启动/保存；
- 同步元数据不进入 `data`，不能进导出/云同步；
- `file://` 下主动关闭同步入口。

## 2. 需要决定什么

不是“要不要 HLC”，而是：

1. 是否继续承诺**跨设备同步**？
2. 如果承诺，云端、认证、托管和运维由谁负责？
3. 是否可以接受一个**自建服务**，还是必须保持纯本地/纯文件交换？

## 3. 选项

### A. 自建同步网关（推荐，若跨设备同步是必须能力）

保留应用的本地-first和现有合并/冲突逻辑，用一个小型自有后端替代 vendor SDK。

```text
WebView (Tauri / Android)
  → HTTPS 自有 API（用户可配置 endpoint）
      → 认证（邮箱验证码或自建 OAuth）
      → wb_sync_docs 单行文档 + rev CAS 存储
  → 现有 syncMerge / 四型冲突 / 冲突 UI
```

要点：

- 后端只做认证、文档读写、CAS（`rev`）、用户隔离；合并规则仍在客户端。
- 不嵌入任何 publishable key / vendor 代码；endpoint 由用户填写或部署者配置。
- 继续保留 `file://` 禁用同步、未登录/断网纯本地降级。
- 同步元数据仍存独立 localStorage key `wb_xiren_sync_v1`。
- 先做最小契约（账号、拉取、条件更新、首次拉取），再做多端冲突 UAT；P4 HLC 放在传输层稳定之后。
- 需要新增 Tauri/Android HTTP 能力（若当前 WebView 的 CORS 不可用），并做 CSP/网络白名单审计。

代价：需要一个自有部署、域名、邮件/认证服务和数据备份；工作量大于“恢复 SDK”。

### B. 恢复受控 vendor SDK

把 WorkBuddy SDK 以受控方式重新引入（私有构建/部署者自备凭据/固定版本并校验哈希）。

- 优点：接入最快，已有认证/表结构经验。
- 缺点：重新引入供应链依赖；公开源码不能带 vendor SDK；需要严格固定版本、哈希、权限与更新策略，且与 v136 安全清理的决策冲突。
- 结论：**没有新的威胁模型和明确运维承诺前，不推荐**；尤其不能把 SDK 直接放回公开仓库。

### C. 明确 local-only，移除云同步承诺

保留 JSON 导入/导出、文件同步、私有影子备份；删除/隐藏同步 UI，更新 README 和产品承诺。

- 优点：最安全、最小维护量，完全符合当前“本地优先”现状。
- 缺点：失去跨设备自动同步；手机与桌面只能靠文件导入导出。
- 适合：同步不是当前产品必需能力，或没有稳定后端/运维投入。

## 4. 推荐

**如果跨设备同步仍是产品必需：选 A（自建同步网关）。**
理由：

- 不把 vendor SDK 放回公开源码；
- 复用现有 `syncMerge` / 冲突四型 / `wb_xiren_sync_v1`，改动集中在传输与身份层；
- 可以按用户/部署配置 endpoint，避免个人凭据进入仓库；
- 符合 local-first 降级原则。

**如果无法承担自有服务，或同步不是当前重点：选 C，并明确删除同步承诺。**
不建议在 A/C 未定之前启动 P4 HLC 或恢复 SDK。

## 5. A 的实施边界（决策通过后才做）

1. **ADR 通过 / 用户确认**：是否允许自有后端与账号体系，谁是运维者。
2. **ADR-137.1 后端契约**：认证、文档行、CAS、错误码、限流、备份；不先改 UI。
3. **传输适配层**：把现有同步代码的 SDK 调用收口到一个小 adapter；无 SDK 时纯本地。
4. **桌面/Android 联调**：HTTPS/CORS/Tauri HTTP 能力、CSP、Android WebView 网络权限/配置。
5. **冲突与首次拉取 UAT**：A 型集合合并、B 型三选一、D 型结构、断网/未登录降级。
6. **P4 HLC 另行评估**：只有真实多端时钟偏差/并发测试证明需要时再做，不预置复杂度。

## 6. 明确不做

- 不在公开仓库恢复 vendor SDK 或真实密钥；
- 不同时做“恢复同步 + P4 HLC + 重新设计冲突模型”；
- 不把同步元数据写进 `data`；
- 不因为云服务不可用而阻止本地启动/保存；
- 不在 `file://` 下偷偷开放同步。

## 7. 决定记录

- 2026-12-15：用户选择 **A（自建同步网关）**。
- 下一步：ADR-137.1 后端契约；先用契约与测试验证，再动同步 UI/适配层；不恢复 vendor SDK。

## 8. 待用户决定

```text
A. 自建同步网关：保留跨设备同步（推荐，需部署/认证/运维）
B. 恢复受控 vendor SDK：最快但供应链与安全代价高
C. local-only：移除同步承诺，只保留导入导出
```

决定前，v137 不写同步代码；P4 HLC / P2-C / 加密 PIN 继续等待。

## 9. B 实测结果（2026-12-15）

**结论：旧凭据仍有效；B 被 CORS/Origin 阻塞，不是凭据吊销。**

- 从 git 历史恢复 SDK 0.1.4，SHA256 校验一致：
  `fd82877f6c3ac9836e604ad400ac5d84b26a39e98d1d871536781046a7ac3d27`
- 从历史恢复旧 `CLOUD_CFG` 与 v130 APK 中同一套配置。
- 构建并安装私有 B Android 测试包（不改公开源码）；登录界面正常出现。
- **第一次误测**：裸 curl 没带 SDK 的 `x-wb-webapp-access-key`，认证接口返回 401 `invalid_client`；这不能说明 key 失效。
- **带旧 publishableKey 重测**：

```text
POST /.cloud/auth/v1/verification
x-wb-webapp-access-key: <old publishableKey>
HTTP/1.1 400 Bad Request
{"code":"INVALID_ARGUMENT","error":"invalid_argument","error_code":3}
```

这是请求参数校验失败，不是 `invalid_client`，说明旧凭据仍然有效。

- CORS 实测（OPTIONS + 精确 Origin）：

```text
允许：
  tauri://localhost
  https://work-life-desk-01613.app.workbuddy.host
  https://www.workbuddy.cn

拒绝：
  http://tauri.localhost      → 403
  https://tauri.localhost     → 403
  https://appassets.androidplatform.net → 403
```

- 因此 B Android/Windows 打包版失败的直接原因是 **旧云端 CORS 只放行三组 Origin，手机与 Windows Tauri 的 Origin 不在其中**。登录页显示的“网络不可用”是客户端统一错误文案。
- 旧 v130 的 Android/Windows 打包壳同样使用这些被拒绝的 Origin；v130 旧账户同步很可能只在 WorkBuddy 托管的 web origin 下工作。这一点需要用户确认之前使用方式。
- 后续用旧 SDK 原生传输（Node，无 CORS）验证两个邮箱：
  - 3985293754@qq.com：验证码验证成功、取得会话、`wb_sync_docs` exists:false
  - 15280879007@163.com：验证码验证成功、取得会话、`wb_sync_docs` exists:false
  - 两个邮箱 `isExistingUser` 均为 false，旧云端没有这两个账号下的文档
- 测试期间未成功登录客户端同步、未拉取或覆盖任何本地数据；手机已恢复公开 v136.4；私有 B 包已删除。
- 要让 B 在 Windows/Android 恢复，需要**原生传输层绕过浏览器 CORS**（Tauri HTTP 插件/命令，Android 原生 HTTP bridge），或让页面运行在旧云端允许的 Origin。当前 v130 直接回退不解决 CORS。
- 以 v130 为基线的私有恢复设计见 `v137-b-private-restore-design.md`。
- 后续设计仍需在 A（自建）与 B（原生传输适配）之间决策；不把 vendor SDK 放回公开源码。
