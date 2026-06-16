create table number_import_batches (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  name text not null default '',
  source text not null default 'admin-json',
  total_count integer not null default 0,
  accepted_count integer not null default 0,
  duplicate_count integer not null default 0,
  failed_count integer not null default 0,
  error_samples jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index number_import_batches_campaign_created_idx
  on number_import_batches(campaign_id, created_at desc);
