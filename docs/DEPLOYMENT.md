# Deployment Runbook

## Backend

1. Install Node.js dependencies:

```bash
cd server
npm ci
```

2. Configure environment:

```text
NODE_ENV=production
PORT=3000
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DB
ADMIN_API_TOKEN=replace-with-long-random-token
EVIDENCE_SIGNING_SECRET=replace-with-long-random-secret
APP_BUSINESS_TIMEZONE=UTC
```

3. Run database migrations:

```bash
npm run migrate
```

4. Build and start:

```bash
npm run build
npm start
```

5. Verify:

```bash
curl http://SERVER_HOST:3000/health
curl http://SERVER_HOST:3000/settings
```

## Android

Set the backend URL before building the APK:

```properties
dev.apiBaseUrl=https://YOUR_API_HOST/
dev.evidenceSigningSecret=replace-with-production-secret
```

Build:

```bash
./gradlew :app:assembleDebug
```

Current distribution target is internal sideloading, not Google Play.

## Operational Controls

Global stop:

```bash
curl -X POST http://SERVER_HOST:3000/admin/settings \
  -H "x-admin-token: $ADMIN_API_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"globalStopSending":true}'
```

Resume sending:

```bash
curl -X POST http://SERVER_HOST:3000/admin/settings \
  -H "x-admin-token: $ADMIN_API_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"globalStopSending":false}'
```

Publish APK update metadata:

```bash
curl -X POST http://SERVER_HOST:3000/admin/settings \
  -H "x-admin-token: $ADMIN_API_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "apkUpdate": {
      "latestVersionCode": 2,
      "latestVersionName": "0.2.0",
      "downloadUrl": "https://YOUR_DOWNLOAD_HOST/app.apk",
      "releaseNotes": "Task execution improvements.",
      "forceUpdate": false,
      "minSupportedVersionCode": 1
    }
  }'
```

## Rollback

- Backend code rollback requires redeploying the previous build.
- Database migrations in this project are forward-only. Take a PostgreSQL backup before running migrations in production.
- Global stop can be used as the immediate kill switch before backend rollback.
