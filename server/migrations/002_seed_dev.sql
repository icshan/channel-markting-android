insert into users (id, username, password_hash)
values ('00000000-0000-0000-0000-000000000001', 'demo', 'dev-only')
on conflict (id) do nothing;

insert into campaigns (
  id,
  name,
  description,
  language,
  status,
  batch_size,
  points_per_success,
  claim_ttl_seconds,
  daily_send_limit
)
values (
  '10000000-0000-0000-0000-000000000001',
  '夏季新品体验活动',
  '向已授权用户发送新品图片、介绍文案和活动链接。',
  'ZH',
  'ACTIVE',
  10,
  10,
  1800,
  30
)
on conflict (id) do nothing;

insert into campaign_content_versions (
  id,
  campaign_id,
  name,
  image_url,
  caption,
  link_url,
  allocation_weight
)
values (
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  '默认版本',
  'https://example.com/campaign-image.png',
  'Channel Marketing campaign message.',
  'https://example.com',
  100
)
on conflict (id) do nothing;

