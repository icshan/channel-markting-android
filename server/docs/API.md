# API Examples

Base URL for local development:

```text
http://localhost:3000
```

## Auth

### Register

```bash
curl -X POST http://localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"username":"demo_user","password":"password123"}'
```

### Login

```bash
curl -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"demo_user","password":"password123"}'
```

Use the returned token:

```bash
TOKEN="..."
curl http://localhost:3000/auth/me \
  -H "authorization: Bearer $TOKEN"
```

## Campaigns

```bash
curl http://localhost:3000/campaigns
```

## Admin Campaigns

Admin APIs require `x-admin-token`. Local default is `dev-admin-token`; production should set `ADMIN_API_TOKEN`.
The server also provides a lightweight built-in admin page at `/admin`.

```bash
ADMIN_TOKEN="dev-admin-token"

curl -X POST http://localhost:3000/admin/campaigns \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "name": "June WhatsApp campaign",
    "description": "Demo campaign",
    "language": "EN",
    "status": "DRAFT",
    "batchSize": 20,
    "pointsPerSuccess": 1,
    "claimTtlSeconds": 3600,
    "dailySendLimit": 200,
    "intervalMinSeconds": 20,
    "intervalMaxSeconds": 60
  }'
```

## Admin Content Versions

```bash
curl -X POST http://localhost:3000/admin/campaigns/10000000-0000-0000-0000-000000000001/content-versions \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "name": "Version A",
    "imageUrl": "https://example.com/campaign-image.png",
    "caption": "Campaign message",
    "linkUrl": "https://example.com",
    "allocationWeight": 1,
    "status": "ACTIVE"
  }'

curl http://localhost:3000/admin/campaigns/10000000-0000-0000-0000-000000000001/content-versions \
  -H "x-admin-token: $ADMIN_TOKEN"
```

## Import Numbers

```bash
curl -X POST http://localhost:3000/campaigns/10000000-0000-0000-0000-000000000001/numbers/import \
  -H 'content-type: application/json' \
  -d '{
    "name": "Initial import",
    "source": "manual-test",
    "numbers": [
      {
        "phone": "+880 1356-044429",
        "consentSource": "manual-test"
      }
    ]
  }'
```

后台导入入口：

```bash
curl -X POST http://localhost:3000/admin/campaigns/10000000-0000-0000-0000-000000000001/numbers/import \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "name": "Initial import",
    "source": "admin-json",
    "numbers": [
      {
        "phone": "+880 1356-044429",
        "consentSource": "manual-test"
      }
    ]
  }'
```

## Admin Number Import Management

```bash
curl http://localhost:3000/admin/campaigns/10000000-0000-0000-0000-000000000001/number-imports \
  -H "x-admin-token: $ADMIN_TOKEN"
```

## Settings, APK Update, Global Stop

App 侧读取公开设置：

```bash
curl http://localhost:3000/settings
```

后台更新设置：

```bash
curl -X POST http://localhost:3000/admin/settings \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "globalStopSending": true,
    "apkUpdate": {
      "latestVersionCode": 2,
      "latestVersionName": "0.2.0",
      "downloadUrl": "https://example.com/app.apk",
      "releaseNotes": "Fixes and task stability improvements.",
      "forceUpdate": false,
      "minSupportedVersionCode": 1
    }
  }'
```

`globalStopSending=true` 会停止开放任务并释放未完成号码；领取、心跳、恢复会返回 `409`。

## Claim Task

```bash
curl -X POST http://localhost:3000/tasks/claim \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "campaignId": "10000000-0000-0000-0000-000000000001",
    "clientIdempotencyKey": "claim-demo-001"
  }'
```

领取任务会检查活动 `dailySendLimit`。如果当天剩余额度不足以领取一整批，会返回 `409`。

## Task Heartbeat, Pause, Resume

```bash
curl -X POST http://localhost:3000/tasks/TASK_ID/heartbeat \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"automationState":"sending"}'

curl -X POST http://localhost:3000/tasks/TASK_ID/pause \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"reason":"USER_PAUSED"}'

curl -X POST http://localhost:3000/tasks/TASK_ID/resume \
  -H "authorization: Bearer $TOKEN"
```

列表、详情、领取、上报结果前会自动释放过期任务：任务状态改为 `EXPIRED`，未完成号码回到 `AVAILABLE`。

## Report Send Result

`SENT` 结果必须带 `evidenceSignature`。签名算法为 `hmac-sha256=<hex>`，密钥来自 `EVIDENCE_SIGNING_SECRET`，签名内容是以下对象的稳定 JSON：

```json
{
  "taskItemId": "...",
  "requestId": "send-demo-001",
  "attemptNo": 1,
  "status": "SENT",
  "evidencePayload": {
    "source": "manual-smoke"
  }
}
```

```bash
curl -X POST http://localhost:3000/send-results \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "taskItemId": "...",
    "requestId": "send-demo-001",
    "attemptNo": 1,
    "status": "SENT",
    "evidencePayload": {
      "source": "manual-smoke"
    },
    "evidenceSignature": "hmac-sha256=..."
  }'
```

## Points Ledger

```bash
curl http://localhost:3000/points/ledger \
  -H "authorization: Bearer $TOKEN"
```
