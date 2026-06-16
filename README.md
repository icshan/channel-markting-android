# Channel Marketing Android

面向活动任务领取和积分结算的 Android 应用及独立管理后台。

首期产品约束、技术设计和验收部署说明见：

- [产品需求文档](docs/PRD.md)
- [系统架构](docs/ARCHITECTURE.md)
- [数据模型](docs/DATA_MODEL.md)
- [开发与验收计划](docs/DELIVERY_PLAN.md)
- [企业级后台规划](docs/ADMIN_ENTERPRISE_PLAN.md)
- [端到端验收清单](docs/E2E_ACCEPTANCE.md)
- [部署说明](docs/DEPLOYMENT.md)
- [后端服务](server/README.md)

## 当前进度

当前已完成的基础能力：

- 已创建 Kotlin + Jetpack Compose Android 工程。
- 已声明仅观察普通 WhatsApp 的无障碍服务。
- 已实现 WhatsApp 安装、无障碍、悬浮窗和通知权限检测。
- 已实现用户主动输入测试号码后打开 WhatsApp 预填会话。
- 已根据真机采集结果实现受控的单号码、单图片自动测试发送流程，等待重新连接真机验证。
- 已加入活动、任务、积分和工具页面。
- 已创建 Node.js + PostgreSQL 后端工程、数据库迁移和基础 API。
- 已实现后端注册登录、Bearer Token 会话，并让 Android 登录、活动列表、任务列表、积分明细、用户信息、登出和领取任务接入真实 API。
- 已实现后台活动创建、内容版本、号码导入批次管理。
- 已实现批量任务心跳、暂停、恢复、每日额度、过期释放。
- 已实现发送证据 HMAC 签名核验和积分明细闭环。
- 已实现公开系统设置、APK 更新信息和全局停发。
- 已实现内置后台管理页 `/admin`，可创建活动、内容版本、导入号码和配置系统设置。
- 已将 Android 批量执行接到正式任务 item：下载后台图片、逐条打开 WhatsApp、无障碍发送、签名上报结果。

本地构建：

```bash
./gradlew :app:assembleDebug
```

Android Debug API 地址默认是 `http://10.0.2.2:3000/`，适合模拟器访问本机。
真机调试时，在 `local.properties` 增加：

```properties
dev.apiBaseUrl=http://电脑局域网IP:3000/
dev.evidenceSigningSecret=dev-evidence-secret
```

然后重新编译安装 APK。

2026-06-11 验证记录：

- `./gradlew :app:assembleDebug :app:testDebugUnitTest` 通过。
- `cd server && npm run build && npm test` 通过。
- `cd server && npm audit --omit=dev` 通过，生产依赖 0 漏洞。
- 真机 WhatsApp 批量自动发送已接入正式任务流，仍需要最后真机端到端验收。

## 首期技术栈

- Android：Kotlin、Jetpack Compose、AccessibilityService
- Backend：Node.js、PostgreSQL
- Admin：Web 管理后台，中英文切换
- Distribution：企业内部 APK 侧载及应用内更新

## 重要说明

首期通过 Android 无障碍服务在前台操作普通 WhatsApp。该方案依赖 WhatsApp
界面结构，存在版本适配、账号限制和自动化误判风险，不以 Google Play 上架为目标。
