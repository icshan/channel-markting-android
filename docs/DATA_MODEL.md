# 数据模型

以下为首期逻辑模型。所有主键建议使用 UUID，时间字段以 UTC 存储。

## 1. 用户与设备

### `users`

- `id`
- `username`，唯一
- `password_hash`
- `status`
- `points_balance`
- `claim_suspended_until`
- `created_at`
- `updated_at`

`points_balance` 是账本汇总缓存，不能作为唯一积分依据。

### `devices`

- `id`
- `user_id`
- `device_fingerprint_hash`
- `public_key`
- `android_version`
- `manufacturer`
- `model`
- `app_version`
- `whatsapp_account_hash`
- `test_status`
- `last_seen_at`
- `created_at`

同一设备可出现在多个用户下，不设置全局唯一绑定关系。

### `user_sessions`

- `id`
- `user_id`
- `device_id`
- `refresh_token_hash`
- `expires_at`
- `revoked_at`

## 2. 活动与内容

### `campaigns`

- `id`
- `name`
- `description`
- `language`
- `status`
- `batch_size`
- `points_per_success`
- `claim_ttl_seconds`
- `daily_send_limit`
- `interval_min_seconds`
- `interval_max_seconds`
- `rest_after_count`
- `rest_seconds`
- `abandon_window_seconds`
- `abandon_limit`
- `claim_suspend_seconds`
- `created_by`
- `started_at`
- `ended_at`
- `created_at`
- `updated_at`

### `campaign_content_versions`

- `id`
- `campaign_id`
- `name`
- `image_asset_id`
- `caption`
- `link_url`
- `allocation_weight`
- `status`
- `created_at`

### `assets`

- `id`
- `type`
- `storage_key`
- `sha256`
- `mime_type`
- `size_bytes`
- `created_at`

## 3. 号码池

### `campaign_numbers`

- `id`
- `campaign_id`
- `phone_e164_encrypted`
- `phone_hash`
- `country_code`
- `consent_source`
- `consented_at`
- `status`
- `invalid_reason`
- `active_assignment_item_id`
- `created_at`
- `updated_at`

活动内对 `(campaign_id, phone_hash)` 建唯一索引。不同活动不做唯一约束。

号码状态：

`AVAILABLE | RESERVED | COMPLETED | INVALID`

### `number_imports`

- `id`
- `campaign_id`
- `file_asset_id`
- `total_rows`
- `accepted_rows`
- `rejected_rows`
- `status`
- `error_report_asset_id`
- `created_by`
- `created_at`

## 4. 任务

### `task_batches`

- `id`
- `campaign_id`
- `user_id`
- `claimed_device_id`
- `status`
- `pause_reason`
- `expires_at`
- `ttl_frozen_at`
- `ttl_remaining_seconds`
- `total_count`
- `success_count`
- `failed_count`
- `invalid_count`
- `current_sequence`
- `client_idempotency_key`
- `started_at`
- `completed_at`
- `created_at`
- `updated_at`

同一用户同时最多三个未结束任务，应由事务和数据库约束共同保证。

### `task_items`

- `id`
- `task_batch_id`
- `campaign_number_id`
- `content_version_id`
- `sequence_no`
- `status`
- `attempt_count`
- `recovery_resend_count`
- `failure_code`
- `content_snapshot`
- `started_at`
- `sent_at`
- `verified_at`
- `created_at`
- `updated_at`

任务项状态：

`PENDING | RUNNING | SENT | FAILED | INVALID | RELEASED`

### `send_attempts`

- `id`
- `task_item_id`
- `attempt_no`
- `device_id`
- `request_id`
- `status`
- `failure_code`
- `evidence_payload`
- `evidence_signature`
- `started_at`
- `reported_at`
- `created_at`

对 `(task_item_id, attempt_no)` 和 `request_id` 建唯一索引。

### `task_heartbeats`

高频心跳不建议永久逐条保存。保留任务表中的最后心跳，同时将异常或抽样心跳写入时序日志。

任务表补充：

- `last_heartbeat_at`
- `last_heartbeat_device_id`
- `automation_state`

## 5. 积分

### `points_ledger`

- `id`
- `user_id`
- `entry_type`
- `amount`
- `balance_after`
- `task_item_id`
- `reversal_of_id`
- `description`
- `created_at`

对奖励类型的 `task_item_id` 建唯一索引，确保单条发送只奖励一次。

账本类型：

`SEND_REWARD | MANUAL_ADJUSTMENT | REVERSAL`

## 6. 风控与通知

### `user_risk_events`

- `id`
- `user_id`
- `device_id`
- `event_type`
- `metadata`
- `created_at`

### `user_claim_suspensions`

- `id`
- `user_id`
- `reason`
- `starts_at`
- `ends_at`
- `released_by`
- `released_at`
- `created_at`

### `notifications`

- `id`
- `type`
- `title_zh`
- `title_en`
- `body_zh`
- `body_en`
- `target_type`
- `target_id`
- `created_at`

### `user_notifications`

- `notification_id`
- `user_id`
- `read_at`

## 7. 系统设置与发布

### `system_settings`

- `key`
- `value`
- `version`
- `updated_by`
- `updated_at`

重要设置包括：

- `business_timezone`
- `global_send_paused`
- `test_phone_number`
- `registration_rate_limits`
- `default_daily_send_limit`

### `app_releases`

- `id`
- `version_name`
- `version_code`
- `apk_asset_id`
- `apk_sha256`
- `update_type`
- `release_notes_zh`
- `release_notes_en`
- `minimum_supported_version_code`
- `published_by`
- `published_at`

### `admin_users`

- `id`
- `username`
- `password_hash`
- `status`
- `last_login_at`
- `created_at`

### `audit_logs`

- `id`
- `admin_user_id`
- `action`
- `resource_type`
- `resource_id`
- `before_data`
- `after_data`
- `ip_address`
- `created_at`

## 8. 关键数据库约束

- 用户名唯一。
- 活动内号码哈希唯一。
- 领取幂等键在用户范围内唯一。
- 一个号码同时只能有一个活动内有效任务项。
- 一个任务项最多一条有效积分奖励。
- 同一平台账号同时最多一个 `RUNNING` 任务。
- 单个任务项尝试序号唯一。
- 已完成任务项不可回退为待执行。
- 积分冲正必须引用原账本记录。

