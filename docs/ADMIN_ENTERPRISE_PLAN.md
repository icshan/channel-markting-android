# Enterprise Admin Plan

This document defines the target enterprise-grade admin system for Channel Marketing. The current built-in `/admin` page is only a verification tool and should not be treated as the final product.

## 1. Goals

- Replace the temporary token-only admin page with a real admin system.
- Support administrator login, role-based permissions, and operation audit logs.
- Manage campaigns, content versions, number pools, tasks, users, points, and system settings.
- Keep risky operations traceable and reversible where possible.
- Provide a maintainable foundation for future web admin development.

## 2. Account And Permission Model

The current `ADMIN_API_TOKEN` is acceptable only for local verification. The production admin must use administrator accounts.

Required capabilities:

- Admin username and password login.
- Password hashing.
- Session or JWT-based authentication.
- Role-based access control.
- Account enable and disable.
- Password change and reset flow.
- Login failure tracking.
- Operation audit logs.

Recommended roles:

| Role | Scope |
| --- | --- |
| `SUPER_ADMIN` | Full system access. |
| `OPERATOR` | Campaign, content, number import, and task operations. |
| `AUDITOR` | Read-only business data and evidence review. |
| `FINANCE` | Points and settlement-related views. Withdrawal is out of current scope. |
| `SUPPORT` | User, device, and task status views. |
| `READONLY` | Read-only admin access. |

Recommended permissions:

```text
campaign:create
campaign:update
campaign:publish
campaign:pause
campaign:view
content:create
content:update
number:import
number:view
task:view
task:stop
points:view
settings:update
admin:user_manage
audit:view
```

## 3. Admin Modules

Recommended top-level menu:

```text
Dashboard
Campaign Management
Content Version Management
Number Pool Management
Task Management
User Management
Points Management
System Settings
Admin Users And Permissions
Audit Logs
```

## 4. Campaign Management

Campaigns are the core business entity. The admin system should support list, create, edit, publish, pause, resume, and end flows.

Recommended fields:

- Campaign name.
- Description.
- Language.
- Status.
- Batch size.
- Points per successful send.
- Daily send limit per user.
- Claim TTL.
- Send interval configuration.
- Rest rule configuration.
- Start time.
- End time.
- Claim round limit or total claim limit.
- Target country or region.
- Risk strategy.
- Created by.
- Updated by.
- Published at.
- Paused at.
- Ended at.

Recommended status flow:

```text
DRAFT -> READY -> ACTIVE -> PAUSED -> ACTIVE -> ENDED
DRAFT -> DELETED
```

Rules:

- Draft campaigns can be edited freely.
- Published campaigns should restrict changes to critical fields.
- Paused campaigns should not allow new claims.
- Ended campaigns should stop or release unfinished tasks according to policy.
- Every status change must create an audit log.

## 5. Content Version Management

Content versions should be managed independently and accessible from campaign detail.

Required capabilities:

- Create content version.
- List content versions.
- Enable or disable a version.
- Preview image.
- Validate image URL and link URL.
- Validate caption length.
- Configure allocation weight.
- Record creator and creation time.

Recommended fields:

```text
campaign_id
name
image_url
link_url
caption
language
allocation_weight
status
review_status
created_by
created_at
```

Important rule:

Task items must keep `content_snapshot` after claim. Historical tasks must not change when an admin edits a content version later.

## 6. Number Pool Management

The number pool should support more than raw JSON import.

Required capabilities:

- Import batch list.
- File upload import.
- Import parsing.
- Validation.
- Deduplication.
- Blacklist filtering.
- Failure reason export.
- Number status filtering.
- Number search.
- Country and region identification.
- Campaign-level number statistics.

Recommended number statuses:

```text
AVAILABLE
RESERVED
COMPLETED
INVALID
BLACKLISTED
RELEASED
```

Recommended import flow:

```text
Upload file -> Parse -> Validate -> Deduplicate -> Blacklist filter -> Persist -> Generate import report
```

## 7. Task Management

The admin should expose task execution visibility and manual controls.

Recommended task fields:

- Task ID.
- Campaign.
- User.
- Status.
- Claim time.
- Expiry time.
- Total count.
- Success count.
- Failed count.
- Invalid count.
- Current automation state.
- Last heartbeat.
- Device information.
- WhatsApp status.
- Points reward status.

Recommended operations:

- View task detail.
- View task item list.
- View send evidence.
- Pause task.
- Stop task.
- Release unfinished numbers.
- Mark abnormal task.
- Recalculate task progress.

Recommended task statuses:

```text
CLAIMED
RUNNING
PAUSED
COMPLETED
EXPIRED
STOPPED
ABNORMAL
```

## 8. User Management

App users should be manageable from the admin system.

Recommended fields:

- Username.
- Status.
- Points balance.
- Registered at.
- Last login time.
- Last task time.
- Device count.
- Task count.
- Successful send count.
- Failed send count.
- Risk status.

Recommended operations:

- View user detail.
- Disable user.
- Restore user.
- Suspend claiming.
- View points ledger.
- View task records.
- View device records.

## 9. Points Management

Withdrawal is not in current scope, but points still need enterprise-grade accounting.

Required capabilities:

- Points ledger list.
- User points balance.
- Task reward records.
- Manual adjustment.
- Reversal.
- Duplicate reward protection.
- Link points ledger to task item.

Recommended entry types:

```text
SEND_REWARD
MANUAL_ADJUSTMENT
REVERSAL
PENALTY
```

All manual adjustments and reversals must write audit logs.

## 10. System Settings

Settings should be split into separate pages instead of a single raw form.

### 10.1 Send Policy Settings

- Global stop sending.
- Default send interval.
- Default rest rule.
- Maximum open tasks per user.
- Default daily send limit.
- Task expiry policy.

### 10.2 APK Update Settings

- Latest version code.
- Latest version name.
- Minimum supported version code.
- APK download URL.
- Release notes.
- Force update.
- Gray rollout ratio.

### 10.3 Security Settings

- Admin session expiry.
- Password policy.
- Login failure lock.
- IP allowlist, future enhancement.

### 10.4 Evidence Signature Settings

- Signing key version.
- Active signing key.
- Key rotation history.

Security rule:

Signing secrets must not be displayed in plaintext. Admins may set or rotate secrets, but cannot read the existing secret.

## 11. Audit Logs

Enterprise admin operations must be traceable.

Recommended fields:

```text
id
admin_user_id
action
resource_type
resource_id
before_snapshot
after_snapshot
ip_address
user_agent
success
failure_reason
created_at
```

Audit logs should cover:

- Login success and failure.
- Campaign create, update, publish, pause, resume, and end.
- Content version changes.
- Number import.
- Task stop and release.
- Points adjustment and reversal.
- System setting changes.
- Admin user and role changes.

## 12. Technical Architecture

The current backend uses Node's built-in HTTP module to keep the dependency surface small for early verification. For an enterprise admin system, the backend should be reorganized by route, middleware, service, and repository.

Recommended backend structure:

```text
server/
  src/
    app.ts
    routes/
      authRoutes.ts
      adminCampaignRoutes.ts
      adminContentRoutes.ts
      adminNumberRoutes.ts
      adminTaskRoutes.ts
      adminUserRoutes.ts
      adminPointsRoutes.ts
      adminSettingsRoutes.ts
    services/
    repositories/
    middlewares/
      authMiddleware.ts
      permissionMiddleware.ts
      auditMiddleware.ts
    schemas/
    db/
```

Recommended admin frontend structure:

```text
admin-web/
  src/
    api/
    auth/
    layouts/
    routes/
    pages/
      Login/
      Dashboard/
      Campaigns/
      ContentVersions/
      NumberPools/
      Tasks/
      Users/
      Points/
      Settings/
      AdminUsers/
      AuditLogs/
```

Recommended frontend stack:

- React.
- TypeScript.
- Ant Design.
- React Router.
- A typed API client.

Reasoning:

Ant Design is a good fit for enterprise admin pages because table, form, modal, upload, pagination, filter, and permission-menu patterns are mature.

## 13. Migration From Current Demo Admin

The current `/admin` page can remain as a temporary local verification tool, but it should not grow into the production admin.

Recommended migration path:

1. Add admin user, role, permission, and audit tables.
2. Add admin login API.
3. Add auth and permission middleware.
4. Add audit middleware.
5. Create `admin-web` frontend project.
6. Implement login page and authenticated layout.
7. Implement campaign management.
8. Implement content version management.
9. Implement number pool import and import report.
10. Implement task management and task detail.
11. Implement user and points views.
12. Implement system settings pages.
13. Keep `/admin` demo page only for local smoke testing or remove it after `admin-web` is stable.

## 14. Suggested Execution Order

Phase 1: Admin security foundation.

- Admin user table.
- Role and permission tables.
- Login API.
- Permission middleware.
- Audit log table.

Phase 2: Formal admin frontend foundation.

- Create `admin-web`.
- Login page.
- Layout and menu.
- Authenticated routing.
- API client.

Phase 3: Business modules.

- Campaign management.
- Content version management.
- Number pool management.
- Task management.

Phase 4: Risk, points, and settings.

- User management.
- Points management.
- Send policy settings.
- APK update settings.
- Evidence signature settings.

Phase 5: Acceptance and hardening.

- End-to-end admin test.
- Android task execution test.
- Audit log review.
- Permission matrix test.
- Deployment documentation update.

