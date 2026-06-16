# 系统架构

## 1. 总体结构

```mermaid
flowchart LR
    A["Android App"] -->|HTTPS API| B["Node.js API"]
    A -->|15 秒心跳| B
    A -->|无障碍操作| W["普通 WhatsApp"]
    C["Web 管理后台"] -->|HTTPS API| B
    B --> D["PostgreSQL"]
    B --> E["Redis"]
    B --> F["对象存储"]
    B --> G["异步任务 Worker"]
    F --> H["活动图片与 APK"]
```

建议首期采用模块化单体，不拆微服务。API、后台任务和管理后台可独立进程部署，但共享同一业务代码和数据库。

## 2. 后端模块

- Authentication：用户、管理员登录及会话。
- Device：设备注册、测试发送、WhatsApp 账号摘要。
- Campaign：活动、内容版本、比例和状态。
- Number Pool：号码导入、规范化、分配和回收。
- Assignment：领取、租约、批次状态和并发控制。
- Execution：心跳、单条结果、暂停和恢复。
- Evidence：证据验签、幂等和异常复核。
- Points：积分账本和余额快照。
- Risk：注册限制、放弃次数和账号暂停。
- Settings：时区、额度、全局停发和测试号码。
- Release：APK 上传、版本策略和下载。
- Notification：App 内通知。
- Audit：管理员敏感操作日志。

## 3. Android 模块

- `app-ui`：Compose 页面、导航及中英文资源。
- `auth`：登录、注册和会话刷新。
- `campaign`：活动列表、详情和领取。
- `task`：我的任务、批量进度和历史。
- `automation`：无障碍状态机及 WhatsApp 页面识别。
- `overlay`：悬浮进度、暂停和终止。
- `device-check`：权限、版本、网络和测试发送。
- `sync`：心跳、结果上报、断点恢复和离线队列。
- `security`：设备密钥、请求签名和完整性信号。
- `update`：版本检查、下载、哈希校验和安装引导。

自动化模块必须与业务页面隔离，并通过明确的状态机驱动，不能把点击步骤散落在 Activity 或 Compose 页面中。

## 4. 自动化状态机

```mermaid
stateDiagram-v2
    [*] --> Preparing
    Preparing --> OpeningChat
    OpeningChat --> AttachingImage
    AttachingImage --> EnteringCaption
    EnteringCaption --> Sending
    Sending --> Verifying
    Verifying --> Reporting: 成功
    Reporting --> Waiting
    Waiting --> OpeningChat: 下一号码
    Verifying --> Retrying: 首次失败
    Retrying --> OpeningChat
    Verifying --> Failed: 重试失败
    Failed --> Reporting
    Preparing --> Paused: 权限/网络/停发/额度
    OpeningChat --> Paused
    Paused --> Preparing: 用户继续
    Reporting --> Completed: 无剩余号码
```

每一步必须具备：

- 最大等待时间。
- 可识别的成功条件。
- 明确的失败原因。
- 页面不匹配时的安全退出。
- 当前分配 ID 和执行序号。

## 5. 任务领取并发

领取号码必须在数据库事务中执行：

1. 锁定当前活动可领取号码。
2. 使用 `FOR UPDATE SKIP LOCKED` 选取固定数量。
3. 创建任务及号码分配。
4. 写入内容版本快照。
5. 更新号码为已占用。
6. 提交事务后返回任务。

若可用号码不足活动配置数量，首期建议不创建任务并返回“暂时领完”，避免用户领取不完整批次。

## 6. 幂等与恢复

- 领取请求带客户端幂等键。
- 每个号码分配有唯一执行 ID。
- 单条结果上报以 `assignment_item_id + attempt_no` 唯一。
- 积分奖励以 `assignment_item_id` 唯一。
- App 本地持久化当前任务、号码序号、状态步骤和最后一次服务端确认。
- App 恢复时先拉取服务端状态，再决定继续或重发当前号码。
- 服务端状态优先，禁止客户端直接覆盖已完成记录。

## 7. 安全

- 密码使用 Argon2id 或 bcrypt 哈希。
- Access Token 短期有效，Refresh Token 支持撤销。
- Android 首次启动生成硬件支持的非对称密钥。
- 发送证据和敏感请求由设备私钥签名。
- APK 使用固定发布证书签名。
- 活动图片和 APK 使用短期签名下载地址。
- 电话号码字段加密存储，日志中禁止输出明文号码。
- 管理员登录失败锁定并记录 IP。
- 管理操作、积分冲正、时区修改和全局停发全部审计。

客户端签名只能提高伪造成本，无法完全阻止 Root、Hook 或修改版客户端。积分风控必须结合服务端行为分析。

## 8. 可观测性

核心指标：

- 领取成功率和号码锁冲突数。
- 单条发送成功率、失败原因和平均耗时。
- 按 App、WhatsApp、Android 版本及机型统计的成功率。
- 重试率、异常恢复重发率和疑似重复率。
- 心跳离线任务数。
- 证据拒绝率及积分冲正率。
- 全局停发指令到设备暂停的延迟。

日志使用任务 ID、分配 ID、用户 ID 和设备 ID 关联，严禁写入完整电话号码及聊天内容。

## 9. 部署建议

首期服务：

- Nginx 或同类网关。
- Node.js API 两个实例。
- Worker 一个或多个实例。
- PostgreSQL 主库。
- Redis 用于短期锁、限流和任务信号。
- S3 兼容对象存储保存图片和 APK。

全局停发不能只依赖 WebSocket。每次心跳和单条结果上报都必须返回当前停发状态，确保连接异常时仍能收敛。

