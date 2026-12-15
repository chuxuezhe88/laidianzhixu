# ADR-137.1 · 自建同步后端契约（Proposed）

- 父决策：`docs/v137-sync-architecture-adr.md` 选择 **A：自建同步网关**
- 状态：**Proposed**，待部署/认证负责人确认；本文件不启动客户端同步代码
- 日期：2026-12-15
- 约束：不恢复 WorkBuddy vendor SDK；不在仓库保存真实 endpoint / key / token

## 1. 目标

用一个小型自有 HTTP 服务替代原 vendor SDK，只提供：

```text
账号认证
单文档读写
乐观并发（rev CAS）
用户隔离
```

合并规则、冲突 UI、同步元数据仍留在客户端：

```text
syncMerge / 冲突四型 / wb_xiren_sync_v1 / 本地优先降级
```

## 2. 服务范围

### 2.1 账号

- 邮箱验证码登录（不依赖 SMS；手机号/短信不属于 v137）。
- 账号由服务端创建；无公开注册的额外营销/资料页面。
- 不保存邮箱验证码明文；验证码 10 分钟过期，单邮箱/单 IP 限流。

### 2.2 文档

- 一个账号一条逻辑文档：`doc_id = "main"`（当前应用是一整份文档）。
- 服务端只存 JSON 原文、`rev`、更新时间、最后写入设备；不解析业务数据。
- 客户端负责合并；服务端不实现 `syncMerge`，避免两端两套冲突规则。

### 2.3 非目标

```text
不做多文档/团队空间/分享链接
不做服务端业务校验（客户端 normalize 是最终校验）
不做实时推送
不做 HLC/CRDT（先验证 CAS + syncMerge 的真实并发）
不做 PIN/本地加密（v1.1 另行决定）
```

## 3. HTTP API（v1）

所有响应 `Content-Type: application/json; charset=utf-8`。

### 3.1 健康检查

```http
GET /v1/health
200 {"ok":true,"apiVersion":"1"}
```

不需要认证。

### 3.2 认证

```http
POST /v1/auth/email/start
{"email":"user@example.com"}
202 {"requestId":"opaque","expiresAt":1797500000000,"resendAfter":60}
```

- 响应不得暴露邮箱是否存在；未知邮箱也返回 202。
- `requestId` 为不可预测随机串；验证码只通过邮件发送。

```http
POST /v1/auth/email/verify
{"email":"user@example.com","requestId":"opaque","code":"123456"}
200 {"token":"opaque","user":{"id":"u_...","email":"user@example.com"},"expiresAt":...}
```

- 错误统一 401，不区分“邮箱不存在/验证码错/过期”。
- 成功后创建用户（首登）并签发短期会话 token；token 不进 URL。

```http
POST /v1/auth/logout
Authorization: Bearer <token>
204
```

```http
GET /v1/me
Authorization: Bearer <token>
200 {"user":{"id":"u_...","email":"user@example.com"}}
```

会话建议 7 天；客户端只在内存/会话层持有，不写 `data`，不写导出。

### 3.3 读取

```http
GET /v1/docs/main
Authorization: Bearer <token>
```

- `200`：`{"rev":7,"updatedAt":1797500000000,"doc":{...},"deviceId":"..."}`
- `404`：账号还没有文档，客户端按“首次推送”处理。
- 服务端只返回该账号自己的行；不存在跨账号读取路径。

### 3.4 条件写入（CAS）

```http
PUT /v1/docs/main
Authorization: Bearer <token>
Content-Type: application/json
If-Match: "7"
```

请求体：

```json
{"doc":{...},"deviceId":"dev_xxx","clientSavedAt":1797500000000}
```

- 首次创建无文档：`If-Match: *`（或 `If-None-Match: *`，实现只保留一种并写死）。
- 服务端仅当当前 `rev == If-Match` 时写入并 `rev+1`。
- `200`：`{"rev":8,"updatedAt":...}`
- `409`（或 `412`，统一选一种）：服务端当前行已领先，返回：

```json
{"error":"stale","rev":8,"updatedAt":...,"doc":{...},"deviceId":"..."}
```

客户端必须：

```text
用返回的服务器文档重新 syncMerge
→ 再次 PUT（新 rev）
→ 最多 3 次；仍冲突则进入现有冲突/重试 UI 或保留本地待下次
```

- `428`：缺少条件头（防止无条件覆盖）。
- `401`：token 无效/过期。
- `413`：文档超限（建议服务端上限 8 MB，最终值由部署决定）。
- `429`：限流；带 `Retry-After`。
- `5xx`：可重试；客户端保持本地 dirty，不阻塞本地保存。

### 3.5 错误信封

```json
{"error":"unauthorized","message":"..."}
```

`error` 为机器码；`message` 不得包含邮箱验证码、token、完整文档。

## 4. 服务端数据模型（最小）

```text
users(id, email_normalized unique, created_at)
otp_requests(id, email_normalized, code_hash, expires_at, attempts, request_id unique, used_at)
sessions(token_hash unique, user_id, expires_at, created_at, revoked_at)
sync_docs(user_id, doc_id, rev, doc_json, updated_at, device_id, unique(user_id, doc_id))
```

- 数据库建议 PostgreSQL/SQLite 均可；**唯一硬要求**是文档写入的 CAS 原子性。
- 备份包含 `sync_docs`；恢复流程必须保留 `rev`，不能把旧文档当新 `rev` 覆盖。
- 日志不记录 `doc` 全文、验证码、token；只记 user_id/rev/状态码/耗时/大小。

## 5. 安全边界

- 生产只允许 HTTPS；HSTS；不提供明文 HTTP。
- CORS 只允许应用实际 origin（精确列表，不用 `*`）：

```text
http://tauri.localhost
https://tauri.localhost
tauri://localhost
https://appassets.androidplatform.net
```

- 若 WebView `fetch` 的 CORS 不可用，Windows 端可走 `tauri-plugin-http`，但必须在 CSP 中只放行选定 endpoint；不得放开整个 `https:`。
- 服务端不信任客户端传来的 user_id；一律从 token 推导。
- 邮箱 OTP 限流：单邮箱/单 IP；验证码哈希；请求幂等；不泄露账号存在。
- 无真实 endpoint/key 进入源码；部署者通过设置页或构建配置注入；公开仓库只留空模板。
- Token 只在内存/会话层；`wb_xiren_sync_v1` 只存 `rev/base/dirty/lastSyncAt`，不存 token。

## 6. 客户端适配范围（后续实现）

1. 保留 `syncUsable()` 的 local-first 判定；新增 endpoint 配置；无 endpoint 即纯本地，不弹错。
2. 把原 `_cloudClient` / SDK 调用收口到一个 `cloudAdapter`：
   - `startEmail` / `verifyEmail` / `logout`
   - `readDoc` / `writeDoc(ifMatch)`
   - 统一错误 → 现有 `syncErrMsg()`。
3. 继续使用现有 `syncMerge`、四型冲突、`syncMeta`、候选快照、回滚；不重写冲突模型。
4. `file://` 仍主动关闭同步入口；未登录/断网/local-only 不阻塞启动和本地保存。
5. 先不接 HLC；只有真实并发出现时钟偏差问题才另立 ADR。

## 7. 验收 / 测试

### 7.1 服务端契约测试

- 认证：验证码过期/错码/重试/限流/未知邮箱均不泄露信息
- 首次 PUT（无文档）→ rev=1
- 正确 If-Match → rev+1
- 过期 If-Match → 409 返回当前文档，不覆盖
- 缺条件头 → 428
- 跨用户 GET/PUT → 404/403（实现选定一种并断言）
- 大小限制 → 413
- 并发两客户端：一个成功，另一个 409，客户端重合并后成功
- 断网/401/429/5xx：客户端保留本地 dirty，不丢数据

### 7.2 客户端/端口测试

- 现有 `port9` 104 条不退化
- 新增 mock server 的拉取/推送/CAS 重试/冲突 UI 路径
- 未配置 endpoint、未登录、断网三种状态应用可启动读写
- `file://` 同步入口关闭且有说明
- 大文档（≥ 2 MB，按现有限制）往返与 409 重试

### 7.3 真机 UAT

- 手机与 Windows 各改 3 条同名/不同记录 → 合并正确
- 两端同时改同一 B 型记录 → 三选一
- 手机离线改、电脑在线改 → 手机上线合并
- 退出登录后本地数据仍在

## 8. 待确认

1. **谁部署后端**：用户自有域名/服务器，还是本地/内网？
2. **邮箱**：自建 SMTP、事务邮件服务，还是一个可控的本地调试码方案？
3. **存储**：PostgreSQL 或 SQLite（取决于部署者）。
4. **Windows/Android 网络路径**：直接 WebView `fetch` + CORS，还是 Tauri HTTP 插件？
5. **token 寿命/会话策略**：7 天是否可接受。
6. **文档大小上限**：建议 8 MB；是否接受。

回答这些后，按“服务端契约测试 → 客户端 adapter → 双端 UAT”实现；**在此之前不改同步 UI、不恢复 vendor SDK、不写 HLC。**
