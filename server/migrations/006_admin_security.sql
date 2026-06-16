-- Phase 1: enterprise admin security foundation.
-- Creates admin users, roles, permissions, sessions and audit log tables.

create table admin_roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table admin_permissions (
  code text primary key,
  description text not null default ''
);

create table admin_role_permissions (
  role_id uuid not null references admin_roles(id) on delete cascade,
  permission_code text not null references admin_permissions(code) on delete cascade,
  primary key (role_id, permission_code)
);

create table admin_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  display_name text not null default '',
  status text not null default 'ACTIVE',
  role_id uuid not null references admin_roles(id),
  last_login_at timestamptz,
  last_login_ip text,
  login_failure_count integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references admin_users(id) on delete cascade,
  token_hash text not null unique,
  ip_address text,
  user_agent text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index admin_sessions_user_idx
  on admin_sessions(admin_user_id, expires_at desc);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references admin_users(id),
  admin_username text,
  action text not null,
  resource_type text not null default '',
  resource_id text,
  before_snapshot jsonb,
  after_snapshot jsonb,
  ip_address text,
  user_agent text,
  success boolean not null default true,
  failure_reason text,
  created_at timestamptz not null default now()
);

create index audit_logs_created_idx on audit_logs(created_at desc);
create index audit_logs_admin_user_idx on audit_logs(admin_user_id, created_at desc);
create index audit_logs_resource_idx on audit_logs(resource_type, resource_id, created_at desc);

-- Static permission catalog matches docs/ADMIN_ENTERPRISE_PLAN.md §2.
insert into admin_permissions (code, description) values
  ('campaign:create',     'Create campaigns'),
  ('campaign:update',     'Update campaign basic fields'),
  ('campaign:publish',    'Publish or activate campaigns'),
  ('campaign:pause',      'Pause / resume / end campaigns'),
  ('campaign:view',       'View campaigns'),
  ('content:create',      'Create content versions'),
  ('content:update',      'Update content versions, enable / disable'),
  ('number:import',       'Import phone numbers into a campaign'),
  ('number:view',         'View campaign number pool and stats'),
  ('task:view',           'View task batches and their items'),
  ('task:stop',           'Pause / stop / release tasks'),
  ('points:view',         'View points ledger'),
  ('points:adjust',       'Manual points adjustment / reversal'),
  ('user:view',           'View end-user list and detail'),
  ('user:manage',         'Disable / restore / suspend users'),
  ('settings:view',       'View system settings'),
  ('settings:update',     'Update system settings'),
  ('admin:user_manage',   'Manage admin users and roles'),
  ('audit:view',          'View audit logs')
on conflict (code) do nothing;

-- Default role catalog per plan §2.
insert into admin_roles (id, code, name, description) values
  ('a0000000-0000-0000-0000-000000000001', 'SUPER_ADMIN', 'Super administrator', 'Full system access.'),
  ('a0000000-0000-0000-0000-000000000002', 'OPERATOR',    'Operator',            'Campaign, content, number import and task operations.'),
  ('a0000000-0000-0000-0000-000000000003', 'AUDITOR',     'Auditor',             'Read-only business data and evidence review.'),
  ('a0000000-0000-0000-0000-000000000004', 'FINANCE',     'Finance',             'Points and settlement-related views.'),
  ('a0000000-0000-0000-0000-000000000005', 'SUPPORT',     'Support',             'User, device, and task status views.'),
  ('a0000000-0000-0000-0000-000000000006', 'READONLY',    'Read-only',           'Read-only admin access.')
on conflict (code) do nothing;

-- Permission matrix.
-- SUPER_ADMIN: all permissions.
insert into admin_role_permissions (role_id, permission_code)
select r.id, p.code
from admin_roles r
cross join admin_permissions p
where r.code = 'SUPER_ADMIN'
on conflict do nothing;

-- OPERATOR: business operations (no admin user mgmt, no points adjust, no settings update).
insert into admin_role_permissions (role_id, permission_code)
select r.id, t.perm_code
from admin_roles r,
     unnest(array[
       'campaign:create','campaign:update','campaign:publish','campaign:pause','campaign:view',
       'content:create','content:update',
       'number:import','number:view',
       'task:view','task:stop',
       'points:view','user:view',
       'settings:view'
     ]) as t(perm_code)
where r.code = 'OPERATOR'
on conflict do nothing;

-- AUDITOR: read-only across business modules + audit log.
insert into admin_role_permissions (role_id, permission_code)
select r.id, t.perm_code
from admin_roles r,
     unnest(array[
       'campaign:view','number:view','task:view',
       'points:view','user:view','settings:view','audit:view'
     ]) as t(perm_code)
where r.code = 'AUDITOR'
on conflict do nothing;

-- FINANCE: points-centric.
insert into admin_role_permissions (role_id, permission_code)
select r.id, t.perm_code
from admin_roles r,
     unnest(array[
       'campaign:view','points:view','points:adjust','user:view'
     ]) as t(perm_code)
where r.code = 'FINANCE'
on conflict do nothing;

-- SUPPORT: support-centric.
insert into admin_role_permissions (role_id, permission_code)
select r.id, t.perm_code
from admin_roles r,
     unnest(array[
       'campaign:view','task:view','user:view','user:manage','number:view'
     ]) as t(perm_code)
where r.code = 'SUPPORT'
on conflict do nothing;

-- READONLY: pure read.
insert into admin_role_permissions (role_id, permission_code)
select r.id, t.perm_code
from admin_roles r,
     unnest(array[
       'campaign:view','number:view','task:view',
       'points:view','user:view','settings:view'
     ]) as t(perm_code)
where r.code = 'READONLY'
on conflict do nothing;
