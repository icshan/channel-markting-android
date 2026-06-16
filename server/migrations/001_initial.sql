create extension if not exists pgcrypto;

create type campaign_status as enum ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED');
create type content_language as enum ('ZH', 'EN');
create type number_status as enum ('AVAILABLE', 'RESERVED', 'COMPLETED', 'INVALID');
create type task_status as enum ('CLAIMED', 'RUNNING', 'PAUSED', 'COMPLETED', 'ABANDONED', 'EXPIRED', 'STOPPED');
create type task_item_status as enum ('PENDING', 'RUNNING', 'SENT', 'FAILED', 'INVALID', 'RELEASED');
create type points_entry_type as enum ('SEND_REWARD', 'MANUAL_ADJUSTMENT', 'REVERSAL');

create table users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  status text not null default 'ACTIVE',
  points_balance integer not null default 0,
  claim_suspended_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  language content_language not null,
  status campaign_status not null default 'DRAFT',
  batch_size integer not null check (batch_size > 0),
  points_per_success integer not null check (points_per_success >= 0),
  claim_ttl_seconds integer not null check (claim_ttl_seconds > 0),
  daily_send_limit integer not null check (daily_send_limit > 0),
  interval_min_seconds integer not null default 20,
  interval_max_seconds integer not null default 60,
  rest_after_count integer not null default 0,
  rest_seconds integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table campaign_content_versions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  name text not null,
  image_url text not null,
  caption text not null,
  link_url text not null,
  allocation_weight integer not null check (allocation_weight > 0),
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now()
);

create table campaign_numbers (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  phone_e164 text not null,
  phone_hash text not null,
  country_code text not null,
  consent_source text not null,
  consented_at timestamptz not null,
  status number_status not null default 'AVAILABLE',
  invalid_reason text,
  active_task_item_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, phone_hash)
);

create table task_batches (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id),
  user_id uuid not null references users(id),
  status task_status not null default 'CLAIMED',
  pause_reason text,
  expires_at timestamptz not null,
  ttl_frozen_at timestamptz,
  ttl_remaining_seconds integer,
  total_count integer not null,
  success_count integer not null default 0,
  failed_count integer not null default 0,
  invalid_count integer not null default 0,
  client_idempotency_key text not null,
  started_at timestamptz,
  completed_at timestamptz,
  last_heartbeat_at timestamptz,
  automation_state text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_idempotency_key)
);

create table task_items (
  id uuid primary key default gen_random_uuid(),
  task_batch_id uuid not null references task_batches(id) on delete cascade,
  campaign_number_id uuid not null references campaign_numbers(id),
  content_version_id uuid not null references campaign_content_versions(id),
  sequence_no integer not null,
  status task_item_status not null default 'PENDING',
  attempt_count integer not null default 0,
  recovery_resend_count integer not null default 0,
  failure_code text,
  content_snapshot jsonb not null,
  started_at timestamptz,
  sent_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_batch_id, sequence_no),
  unique (campaign_number_id, task_batch_id)
);

alter table campaign_numbers
  add constraint campaign_numbers_active_task_item_fk
  foreign key (active_task_item_id) references task_items(id);

create table send_attempts (
  id uuid primary key default gen_random_uuid(),
  task_item_id uuid not null references task_items(id) on delete cascade,
  attempt_no integer not null,
  request_id text not null unique,
  status text not null,
  failure_code text,
  evidence_payload jsonb not null default '{}'::jsonb,
  evidence_signature text,
  started_at timestamptz,
  reported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (task_item_id, attempt_no)
);

create table points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  entry_type points_entry_type not null,
  amount integer not null,
  balance_after integer not null,
  task_item_id uuid references task_items(id),
  reversal_of_id uuid references points_ledger(id),
  description text not null,
  created_at timestamptz not null default now()
);

create unique index points_ledger_send_reward_item_uidx
  on points_ledger(task_item_id)
  where entry_type = 'SEND_REWARD';

create index campaign_numbers_available_idx
  on campaign_numbers(campaign_id, status, created_at);

create index task_batches_user_status_idx
  on task_batches(user_id, status, created_at desc);

create index task_items_batch_status_idx
  on task_items(task_batch_id, status, sequence_no);

