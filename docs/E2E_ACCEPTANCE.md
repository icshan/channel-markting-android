# End-to-End Acceptance Checklist

This checklist covers the first runnable backend + Android flow.

## 1. Backend Readiness

```bash
cd server
npm install
cp .env.example .env
npm run migrate
npm run dev
```

Required environment values:

- `DATABASE_URL`
- `ADMIN_API_TOKEN`
- `EVIDENCE_SIGNING_SECRET`

Acceptance:

- `GET /health` returns `{ "ok": true }`.
- `GET /settings` returns `globalStopSending` and `apkUpdate`.
- `npm run build`, `npm test`, and `npm audit --omit=dev` pass.

## 2. Admin Setup

You can use the built-in page:

```text
http://localhost:3000/admin
```

Or use the API calls below.

Create a campaign:

```bash
curl -X POST http://localhost:3000/admin/campaigns \
  -H "x-admin-token: $ADMIN_API_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "name": "Acceptance Campaign",
    "description": "E2E test campaign",
    "language": "EN",
    "status": "ACTIVE",
    "batchSize": 2,
    "pointsPerSuccess": 1,
    "claimTtlSeconds": 3600,
    "dailySendLimit": 20
  }'
```

Create one active content version, then import at least two valid phone numbers with:

- `POST /admin/campaigns/:id/content-versions`
- `POST /admin/campaigns/:id/numbers/import`
- `GET /admin/campaigns/:id/number-imports`

Acceptance:

- Campaign appears in `GET /campaigns`.
- Number import stats show enough `available` numbers.
- Content version listing returns at least one `ACTIVE` version.

## 3. Android Login and Data

Build APK:

```bash
./gradlew :app:assembleDebug :app:testDebugUnitTest
```

For physical devices, set `dev.apiBaseUrl` in `local.properties`:

```properties
dev.apiBaseUrl=http://COMPUTER_LAN_IP:3000/
```

Acceptance:

- User can register or login.
- Activity list loads from backend.
- Points page shows current user, points balance, ledger, and logout.
- Global stop setting shows a visible warning and disables campaign claim.

## 4. Task Execution APIs

Acceptance API path:

1. `POST /tasks/claim`
2. `POST /tasks/:id/heartbeat`
3. `POST /tasks/:id/pause`
4. `POST /tasks/:id/resume`
5. `GET /tasks/:id/items`
6. `POST /send-results`

For `SENT`, sign the evidence payload with `EVIDENCE_SIGNING_SECRET`.

Acceptance:

- Claim creates a task batch and reserves numbers.
- Heartbeat moves task to `RUNNING`.
- Pause freezes TTL; resume restores execution.
- Expired tasks release unfinished numbers.
- Daily quota blocks additional claims when remaining quota is below one batch.
- Valid signed `SENT` result creates one points ledger entry.
- Duplicate send result does not duplicate points.

Android execution path:

1. User opens task page.
2. User taps `批量执行`.
3. App loads `/tasks/:id/items`.
4. App downloads each item image from `imageUrl`.
5. App opens WhatsApp image share for one item at a time.
6. Accessibility service sends the image and waits for WhatsApp sent status.
7. App signs evidence and posts `/send-results`.
8. App continues with the next item until the batch is done or user cancels.

## 5. Global Stop and APK Update

Acceptance:

- `POST /admin/settings` with `globalStopSending=true` stops open tasks.
- Open task items that are not final are released.
- App reads `/settings` and disables claiming.
- APK update fields are visible in Android activity page when `downloadUrl` is set.

## 6. WhatsApp Device Validation

Manual validation still requires a physical Android device.

Acceptance:

- Ordinary WhatsApp is installed and logged in by the user.
- Accessibility service is enabled.
- Overlay and notification permissions are granted where required.
- Controlled single-send technical validation is executed before enabling batch automation.
