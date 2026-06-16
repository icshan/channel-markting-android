# Channel Marketing Server

Node.js + PostgreSQL backend for campaigns, number assignment, task execution and points.

The HTTP layer currently uses Node's built-in `http` module to keep the dependency surface small.

## Setup

```bash
cd server
npm install
cp .env.example .env
npm run migrate
npm run dev
```

启动时会按 `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` 自动创建/更新一个 SUPER_ADMIN 账号（仅当数据库尚无超管时插入），用于首次登录企业后台。

## Enterprise Admin Frontend (admin-web)

新版企业级后台前端位于仓库根目录的 `admin-web/`（Vite + React + Antd + MobX）。本地启动：

```bash
cd admin-web
npm install
cp .env.example .env   # 默认 VITE_API_BASE=/api，由 vite proxy 转发到 :3000
npm run dev            # http://localhost:5173
```

后端默认监听 `:3000`；admin-web 的 Vite 开发代理已配置 `/api -> http://localhost:3000`。使用 `ADMIN_BOOTSTRAP_USERNAME/PASSWORD` 在登录页登录即可。

> 旧的内置 `/admin` HTML demo 仍保留，仅供本地冒烟，待 admin-web 稳定后移除。

## Current Scope

Implemented foundation:

- SQL migrations
- Health API
- Username/password register, login, bearer sessions, logout
- Admin token protected campaign creation
- Built-in `/admin` management page
- Admin content version creation and listing
- Admin number import batch listing and pool stats
- Campaign listing and detail
- Number import by JSON payload with import batch records
- Atomic task claim
- Task listing
- Task heartbeat, pause, resume, expiry release and daily quota check
- Send result reporting
- HMAC evidence signature verification before send rewards
- Idempotent points ledger for successful sends
- Public settings endpoint for global stop and APK update

Task APIs accept `Authorization: Bearer <token>`. The legacy `x-user-id` header remains as a temporary development fallback.
Admin APIs require `x-admin-token: <ADMIN_API_TOKEN>`.

See [API examples](docs/API.md).

Open the basic admin page in a browser:

```text
http://localhost:3000/admin
```
